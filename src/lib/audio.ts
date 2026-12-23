import type { AccentDef, AppSettings } from '../types';
import { ensureGateway, gatewayHeaders } from './gateway';

let currentAudio: HTMLAudioElement | null = null;
let currentAudioUrl: string | null = null;
let currentUtterance: SpeechSynthesisUtterance | null = null;
let speakToken = 0;

export function stopSpeaking(): void {
  speakToken += 1;
  if (currentAudio) {
    try {
      currentAudio.pause();
      currentAudio.currentTime = 0;
    } catch {
      // ignore
    }
    currentAudio = null;
  }
  if (currentAudioUrl) {
    URL.revokeObjectURL(currentAudioUrl);
    currentAudioUrl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }
  currentUtterance = null;
}

function cleanForSpeech(text: string): string {
  return text
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/[*_`#>~]/g, '')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1400);
}

function browserVoices(): SpeechSynthesisVoice[] {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
  try {
    return window.speechSynthesis.getVoices();
  } catch {
    return [];
  }
}

function pickBrowserVoice(accent: AccentDef, override?: string): SpeechSynthesisVoice | undefined {
  const voices = browserVoices();
  if (override?.trim()) {
    const exact = voices.find((voice) => voice.name === override || voice.voiceURI === override);
    if (exact) return exact;
  }
  const exactLang = voices.find((voice) => voice.lang.replace('_', '-') === accent.speechLang);
  if (exactLang) return exactLang;
  const prefix = accent.speechLang.split('-')[0];
  return (
    voices.find((voice) => voice.lang.toLowerCase().startsWith(prefix.toLowerCase())) ??
    voices.find((voice) => voice.default)
  );
}

function speakWithBrowser(text: string, accent: AccentDef, settings: AppSettings, token: number): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || typeof SpeechSynthesisUtterance === 'undefined') {
      resolve();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const voice = pickBrowserVoice(accent, settings.speech.voice);
      if (voice) utterance.voice = voice;
      utterance.lang = accent.speechLang;
      utterance.rate = Math.min(1.6, Math.max(0.6, settings.speech.rate || 1));
      utterance.pitch = 1;
      currentUtterance = utterance;
      const finish = () => {
        if (token === speakToken) {
          currentUtterance = null;
          resolve();
        }
      };
      utterance.onend = finish;
      utterance.onerror = finish;
      window.speechSynthesis.speak(utterance);
      // Safari occasionally never fires onend when the tab is backgrounded; don't hang callers forever.
      window.setTimeout(finish, Math.max(8000, text.length * 180));
    } catch {
      resolve();
    }
  });
}

async function playAudioBlob(blob: Blob, token: number): Promise<boolean> {
  if (token !== speakToken) return false;
  const url = URL.createObjectURL(blob);
  if (currentAudioUrl) URL.revokeObjectURL(currentAudioUrl);
  currentAudioUrl = url;
  const audio = new Audio(url);
  currentAudio = audio;
  return new Promise((resolve) => {
    let settled = false;
    const done = (ok: boolean) => {
      if (settled) return;
      settled = true;
      if (currentAudio === audio) {
        currentAudio = null;
        if (currentAudioUrl === url) {
          URL.revokeObjectURL(url);
          currentAudioUrl = null;
        }
      }
      resolve(ok);
    };
    audio.onended = () => done(true);
    audio.onerror = () => done(false);
    audio.play().catch(() => done(false));
  });
}

/**
 * Speak a line using the configured voice provider, with graceful browser fallback.
 * The promise resolves when playback ends (or immediately if speech is unavailable).
 */
export async function speakText(
  rawText: string,
  options: { accent: AccentDef; settings: AppSettings; rate?: number },
): Promise<void> {
  const text = cleanForSpeech(rawText);
  if (!text) return;
  stopSpeaking();
  const token = speakToken;
  const { accent, settings } = options;
  const effectiveSettings: AppSettings = {
    ...settings,
    speech: { ...settings.speech, rate: options.rate ?? settings.speech.rate },
  };

  if (settings.speech.provider !== 'browser') {
    try {
      const gatewayBase = await ensureGateway(settings);
      if (gatewayBase !== null) {
        const voice = settings.speech.voice?.trim() || accent.voiceA;
        const response = await fetch(`${gatewayBase}/api/tts`, {
          method: 'POST',
          headers: gatewayHeaders(settings),
          body: JSON.stringify({
            provider: settings.speech.provider,
            text,
            voice,
            lang: accent.speechLang.split('-')[0],
            rate: effectiveSettings.speech.rate,
          }),
          signal: AbortSignal.timeout(60_000),
        });
        if (token !== speakToken) return;
        if (response.ok) {
          const blob = await response.blob();
          const played = await playAudioBlob(blob, token);
          if (played) return;
        }
      }
    } catch {
      // fall through to browser speech
    }
  }
  await speakWithBrowser(text, accent, effectiveSettings, token);
}

export function browserSpeechAvailable(): boolean {
  return typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined';
}

export function speechRecognitionAvailable(): boolean {
  if (typeof window === 'undefined') return false;
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

interface RecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  abort: () => void;
  onresult: ((event: { resultIndex: number; results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
}

/** Start browser dictation. Returns a stop function, or null when unsupported. */
export function startDictation(
  lang: string,
  handlers: {
    onInterim?: (text: string) => void;
    onFinal: (text: string) => void;
    onError?: (error: string) => void;
    onEnd?: () => void;
  },
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { SpeechRecognition?: new () => RecognitionLike; webkitSpeechRecognition?: new () => RecognitionLike };
  const Ctor = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!Ctor) return null;
  let recognition: RecognitionLike;
  try {
    recognition = new Ctor();
  } catch {
    return null;
  }
  recognition.lang = lang;
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;
  recognition.onresult = (event) => {
    let interim = '';
    let final = '';
    for (let i = event.resultIndex; i < event.results.length; i += 1) {
      const result = event.results[i];
      const transcript = result?.[0]?.transcript ?? '';
      if (result.isFinal) final += transcript;
      else interim += transcript;
    }
    if (interim) handlers.onInterim?.(interim);
    if (final.trim()) handlers.onFinal(final.trim());
  };
  recognition.onerror = (event) => handlers.onError?.(event.error);
  recognition.onend = () => handlers.onEnd?.();
  try {
    recognition.start();
  } catch {
    return null;
  }
  return () => {
    try {
      recognition.stop();
    } catch {
      // ignore
    }
  };
}
