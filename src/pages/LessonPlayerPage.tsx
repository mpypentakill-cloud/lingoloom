import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Link, useParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Bookmark,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  Captions,
  Check,
  CheckCircle2,
  Clock,
  CloudDownload,
  Eye,
  EyeOff,
  GraduationCap,
  HardDriveDownload,
  Headphones,
  Info,
  LibraryBig,
  Lightbulb,
  ListMusic,
  LoaderCircle,
  MousePointerClick,
  Pause,
  Play,
  RotateCcw,
  SearchX,
  SkipBack,
  SkipForward,
  Sparkles,
  Square,
  Volume2,
  WifiOff,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Artwork } from '../components/Artwork';
import { EmptyState, ProgressRing, Waveform, useOnlineStatus } from '../components/ui';
import { LEVEL_LABELS, LESSON_TYPE_MAP, TOPIC_MAP } from '../data/catalog';
import { allLessons, lessonById } from '../data/content';
import { getAccent, getLanguage, languageNameForPrompt } from '../data/languages';
import { friendlyAiError, explainInContext } from '../lib/ai';
import { browserSpeechAvailable, speakText, stopSpeaking } from '../lib/audio';
import { formatDuration as formatClock, formatMonthDay } from '../lib/date';
import {
  getLocalLookup,
  lookupWord,
  tokenizeLine,
  type LocalLookup,
  type LookupResult,
} from '../lib/dictionary';
import { resolveLessonAudio, type ResolvedLessonAudio } from '../lib/offline';
import { localized, useUiCopy } from '../lib/ui';
import { hasAiConfig, useAppStore } from '../store';
import type { Lesson, LessonType, LocalizedText, TranscriptSegment, UiLocale } from '../types';
import './player.css';

/* -------------------------------------------------------------------------- */
/* Types + small helpers                                                       */
/* -------------------------------------------------------------------------- */

type SubtitleMode = 'off' | 'target' | 'bilingual';
type AudioState = 'loading' | 'offline' | 'streaming' | 'missing' | 'speech';

interface LookupState {
  word: string;
  segmentIndex: number;
  local: LocalLookup;
  result: LookupResult | null;
  loading: boolean;
  error: string | null;
}

interface AiState {
  loading: boolean;
  text: string;
  error: string | null;
}

interface LookupPanelProps {
  lesson: Lesson;
  locale: UiLocale;
  L: (zh: string, en: string) => string;
  lookup: LookupState | null;
  ai: AiState;
  suggestions: string[];
  currentLine: number;
  hasAi: boolean;
  savedWord: boolean;
  onSelectWord: (word: string, segmentIndex: number) => void;
  onPronounce: (text: string) => void;
  onSaveWord: () => void;
  onExplain: () => void;
  onCancelExplain: () => void;
}

const SPEEDS = [0.75, 1, 1.15] as const;
const COMPACT_QUERY = '(max-width: 1240px)';

const TYPE_ICONS: Record<LessonType, LucideIcon> = {
  video: Captions,
  podcast: Headphones,
  story: BookOpen,
  dialogue: Bookmark,
  news: ListMusic,
  film: Eye,
};

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function normalizeKey(text: string): string {
  return text.toLowerCase().replace(/[’]/g, "'").replace(/\s+/g, ' ').trim();
}

function targetTag(language: Lesson['language']): string {
  if (language === 'zh') return 'zh-CN';
  if (language === 'es') return 'es';
  return 'en';
}

/**
 * The second line under a target line. When the lesson is already in the
 * interface language, we show the learner's *other* language instead, so the
 * bilingual mode always gives a genuine translation.
 */
function translationFor(segment: TranscriptSegment, lessonLanguage: Lesson['language'], locale: UiLocale): string {
  const tr = segment.translations;
  if (lessonLanguage === locale) {
    const other = locale === 'zh' ? tr.en : tr.zh;
    return other || (locale === 'zh' ? tr.zh : tr.en) || '';
  }
  return (locale === 'zh' ? tr.zh || tr.en : tr.en || tr.zh) || '';
}

function estimateSpeechSeconds(text: string, language: Lesson['language']): number {
  const trimmed = text.trim();
  if (!trimmed) return 4;
  if (language === 'zh' || /[\u3400-\u9fff]/.test(trimmed)) {
    return Math.max(4, Math.min(90, Math.round(trimmed.length / 4.2)));
  }
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  return Math.max(3, Math.min(90, Math.round(words / 2.4 + 1.4)));
}

function errorName(error: unknown): string {
  if (error instanceof DOMException) return error.name || '';
  if (error && typeof error === 'object' && 'name' in error) {
    return String((error as { name?: unknown }).name ?? '');
  }
  return '';
}

function isCompactViewport(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia(COMPACT_QUERY).matches
  );
}

/* -------------------------------------------------------------------------- */
/* Page entry                                                                  */
/* -------------------------------------------------------------------------- */

export default function LessonPlayerPage() {
  const { lessonId } = useParams<{ lessonId: string }>();
  const { L } = useUiCopy();
  const customContent = useAppStore((state) => state.customContent);
  const lesson = useMemo(
    () => (lessonId ? lessonById(lessonId, customContent) : undefined),
    [lessonId, customContent],
  );

  if (!lesson) {
    return (
      <div className="player-missing">
        <div className="player-missing__card card">
          <EmptyState
            icon={<SearchX size={26} />}
            title={L('这节课走丢了。', 'This lesson has wandered off.')}
            description={L(
              '它可能还没印出来，或者换了个名字。回内容库翻翻别的内容，总有一篇刚好够得着。',
              'It may not be printed yet, or it has changed its name. Head back to the library — something there will be just within reach.',
            )}
            action={
              <Link to="/library" className="btn btn--primary">
                <ArrowLeft size={16} aria-hidden="true" />
                {L('回到内容库', 'Back to the library')}
              </Link>
            }
          />
        </div>
      </div>
    );
  }

  return <LessonStudio key={lesson.id} lesson={lesson} />;
}

/* -------------------------------------------------------------------------- */
/* The studio                                                                  */
/* -------------------------------------------------------------------------- */

function LessonStudio({ lesson }: { lesson: Lesson }) {
  const { locale, L } = useUiCopy();
  const online = useOnlineStatus();

  const customContent = useAppStore((state) => state.customContent);
  const installedPacks = useAppStore((state) => state.installedPacks);
  const progress = useAppStore((state) => state.progress);
  const settings = useAppStore((state) => state.settings);
  const chunks = useAppStore((state) => state.chunks);
  const addChunk = useAppStore((state) => state.addChunk);
  const setLessonProgress = useAppStore((state) => state.setLessonProgress);
  const completeLesson = useAppStore((state) => state.completeLesson);
  const recordActivity = useAppStore((state) => state.recordActivity);
  const pushToast = useAppStore((state) => state.pushToast);

  const total = lesson.segments.length;
  const accent = getAccent(lesson.language, lesson.accentId);
  const languageDef = getLanguage(lesson.language);
  const typeDef = LESSON_TYPE_MAP[lesson.type];
  const TypeIcon = TYPE_ICONS[lesson.type];
  const targetLabel = lesson.language === 'en' ? 'English' : languageDef.nativeName;
  const targetLangTag = targetTag(lesson.language);
  const uiLangTag = locale === 'zh' ? 'zh-CN' : 'en';
  const hasAi = hasAiConfig({ settings });
  const speechAvailable = browserSpeechAvailable() || settings.speech.provider !== 'browser';

  const lessonState = progress.lessonProgress[lesson.id];
  const completed =
    progress.completedLessonIds.includes(lesson.id) || Boolean(lessonState?.completedAt);
  const savedSegment = lessonState?.segment ?? 0;
  const initialIndex = savedSegment >= 0 && savedSegment < total ? savedSegment : 0;

  const notes = useMemo(
    () =>
      lesson.segments
        .map((segment, index) => ({ segment, index }))
        .filter((item) => Boolean(item.segment.note)),
    [lesson],
  );
  const nextLesson = useMemo(() => {
    const candidates = allLessons(customContent).filter(
      (item) => item.language === lesson.language && item.id !== lesson.id,
    );
    return candidates.find((item) => item.level === lesson.level) ?? candidates[0] ?? null;
  }, [customContent, lesson]);
  const tokens = useMemo(
    () => lesson.segments.map((segment) => tokenizeLine(segment.text, lesson.language)),
    [lesson],
  );
  const glossaryKeys = useMemo(
    () => lesson.segments.map((segment) => Object.keys(segment.glossary ?? {})),
    [lesson],
  );

  /* ---------------------------- playback state --------------------------- */

  const [current, setCurrent] = useState(initialIndex);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [rate, setRate] = useState(1);
  const [mode, setMode] = useState<SubtitleMode>('bilingual');
  const [audio, setAudio] = useState<ResolvedLessonAudio | null>(null);
  const [audioLoading, setAudioLoading] = useState(true);
  const [audioError, setAudioError] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [ttsNonce, setTtsNonce] = useState(0);
  const [ttsActive, setTtsActive] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  /* --------------------------- lookup + sheet state ---------------------- */

  const [lookup, setLookup] = useState<LookupState | null>(null);
  const [ai, setAi] = useState<AiState>({ loading: false, text: '', error: null });
  const [sheetOpen, setSheetOpen] = useState(false);

  /* --------------------------------- refs -------------------------------- */

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const currentRef = useRef(current);
  currentRef.current = current;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const ttsTokenRef = useRef(0);
  const ttsActiveRef = useRef(false);
  const lookupTokenRef = useRef(0);
  const aiAbortRef = useRef<AbortController | null>(null);
  const aiTokenRef = useRef(0);
  const segRefs = useRef<Array<HTMLLIElement | null>>([]);
  const railRef = useRef<HTMLElement | null>(null);
  const mountedRef = useRef(false);
  const prevScrollCurrent = useRef(current);

  const fallbackDuration = useMemo(
    () => estimateSpeechSeconds(lesson.segments[current]?.text ?? '', lesson.language),
    [lesson, current],
  );

  /* ------------------------------ derived view --------------------------- */

  const segment = lesson.segments[current] ?? lesson.segments[0];
  const activeTranslation = translationFor(segment, lesson.language, locale);
  const showsSpeaker = lesson.type === 'video' || lesson.type === 'film' || lesson.type === 'dialogue';
  const progressPercent = completed || ended ? 100 : Math.round((current / Math.max(1, total)) * 100);
  const listened = completed || ended ? total : current;
  const shownDuration = audioError ? fallbackDuration : duration;
  const rangeMax = Math.max(0.1, shownDuration || 0.1);
  const rangeValue = Math.max(0, Math.min(currentTime, rangeMax));
  const rangePercent =
    shownDuration > 0 ? Math.max(0, Math.min(100, (rangeValue / shownDuration) * 100)) : 0;
  const audioState: AudioState = audioError
    ? 'speech'
    : audioLoading
      ? 'loading'
      : audio?.offline
        ? 'offline'
        : !online
          ? 'missing'
          : 'streaming';
  const packCoversLesson = audio
    ? audio.offline
    : installedPacks.some((pack) => pack.lessonIds.includes(lesson.id));
  const offlineHint = !online && !packCoversLesson;
  const suggestions = glossaryKeys[current]?.slice(0, 3) ?? [];
  const savedWord = Boolean(
    lookup &&
      chunks.some(
        (chunk) =>
          chunk.language === lesson.language && normalizeKey(chunk.text) === normalizeKey(lookup.word),
      ),
  );

  const speakerLabel = (speaker?: 'A' | 'B'): string => {
    if (speaker === 'A') return L('说话人 A', 'Speaker A');
    if (speaker === 'B') return L('说话人 B', 'Speaker B');
    return L('旁白', 'Narrator');
  };

  /* ------------------------------ callbacks ------------------------------ */

  const advanceAfterEnd = useCallback(() => {
    const index = currentRef.current;
    if (index < total - 1) {
      setCurrent(index + 1);
    } else {
      setPlaying(false);
      setEnded(true);
    }
  }, [total]);

  const handlePlayError = useCallback((error: unknown) => {
    const name = errorName(error);
    if (name === 'AbortError') return;
    if (name === 'NotAllowedError') {
      setPlaying(false);
      setAudioBlocked(true);
      return;
    }
    setAudioError(true);
  }, []);

  const togglePlay = () => {
    if (audioLoading) return;
    setAudioBlocked(false);
    if (playing) {
      setPlaying(false);
      return;
    }
    stopSpeaking();
    setEnded(false);
    if (!audio) setAudioError(true);
    setPlaying(true);
  };

  const replayCurrent = () => {
    setAudioBlocked(false);
    setEnded(false);
    if (audioError || !audio) {
      setAudioError(true);
      setPlaying(true);
      setTtsNonce((value) => value + 1);
      return;
    }
    const el = audioRef.current;
    if (!el) return;
    try {
      el.currentTime = 0;
    } catch {
      // Some browsers throw before enough data has arrived; the src effect will recover.
    }
    setCurrentTime(0);
    const promise = el.play();
    if (promise) promise.catch((error: unknown) => handlePlayError(error));
    setPlaying(true);
  };

  const jumpTo = (index: number) => {
    const target = Math.max(0, Math.min(total - 1, index));
    setAudioBlocked(false);
    setEnded(false);
    if (target === currentRef.current) {
      replayCurrent();
      return;
    }
    stopSpeaking();
    setPlaying(true);
    setCurrent(target);
  };

  const prevLine = () => {
    if (current > 0) jumpTo(current - 1);
  };

  const nextLine = () => {
    if (current < total - 1) jumpTo(current + 1);
  };

  const seekTo = (value: number) => {
    const el = audioRef.current;
    if (!el || audioError) return;
    try {
      el.currentTime = value;
    } catch {
      return;
    }
    setCurrentTime(value);
    setEnded(false);
  };

  const pronounce = (text: string) => {
    if (!text.trim()) return;
    if (playingRef.current) setPlaying(false);
    window.setTimeout(() => {
      void speakText(text, { accent, settings });
    }, 90);
  };

  const selectWord = (rawWord: string, segmentIndex: number) => {
    const source = lesson.segments[segmentIndex];
    if (!source) return;
    const local = getLocalLookup(rawWord, lesson.language, source, customContent);
    const word = local.word || rawWord;
    lookupTokenRef.current += 1;
    const token = lookupTokenRef.current;

    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    aiTokenRef.current += 1;
    setAi({ loading: false, text: '', error: null });

    const wantsExternal =
      lesson.language !== 'zh' &&
      settings.dictionary.sources.some(
        (sourceName) =>
          sourceName === 'wiktionary' ||
          (lesson.language === 'en' && sourceName === 'dictionaryapi'),
      );
    setLookup({ word, segmentIndex, local, result: null, loading: wantsExternal, error: null });
    if (isCompactViewport()) {
      setSheetOpen(true);
    } else {
      // Bring the lookup panel back into view even if the rail was scrolled down.
      railRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
    }
    if (!wantsExternal) return;

    void lookupWord({
      word,
      language: lesson.language,
      segment: source,
      settings,
      custom: customContent,
    })
      .then((result) => {
        if (lookupTokenRef.current !== token) return;
        setLookup((previous) => (previous ? { ...previous, result, loading: false } : previous));
      })
      .catch(() => {
        if (lookupTokenRef.current !== token) return;
        setLookup((previous) =>
          previous
            ? {
                ...previous,
                loading: false,
                error: L('在线词典暂时不可用，请稍后再试。', 'The online dictionary is unavailable right now.'),
              }
            : previous,
        );
      });
  };

  const runExplain = () => {
    if (!lookup || !hasAi) return;
    const source = lesson.segments[lookup.segmentIndex];
    if (!source) return;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    const token = aiTokenRef.current + 1;
    aiTokenRef.current = token;
    setAi({ loading: true, text: '', error: null });
    explainInContext({
      settings,
      word: lookup.word,
      line: source.text,
      languageName: languageNameForPrompt(lesson.language, locale),
      uiLocale: locale,
      signal: controller.signal,
    })
      .then((text) => {
        if (aiTokenRef.current !== token) return;
        setAi({ loading: false, text: text.trim(), error: null });
      })
      .catch((error: unknown) => {
        if (aiTokenRef.current !== token || controller.signal.aborted) return;
        setAi({ loading: false, text: '', error: friendlyAiError(error, locale) });
      })
      .finally(() => {
        if (aiAbortRef.current === controller) aiAbortRef.current = null;
      });
  };

  const cancelExplain = () => {
    aiTokenRef.current += 1;
    aiAbortRef.current?.abort();
    aiAbortRef.current = null;
    setAi({ loading: false, text: '', error: null });
  };

  const saveLookupWord = () => {
    if (!lookup) return;
    const source = lesson.segments[lookup.segmentIndex];
    const local = getLocalLookup(lookup.word, lesson.language, source, customContent);
    const sense = local.local[0]?.senses[0];
    const externalDefinition = lookup.result?.external?.entries[0]?.definition;
    const meaning =
      (local.contextual ? localized(local.contextual, locale) : '') ||
      (sense ? localized(sense.definition, locale) : '') ||
      externalDefinition ||
      L('（释义待补充）', '(meaning to be added)');
    const meaningEn = local.contextual?.en || sense?.definition.en || externalDefinition;
    const existed = chunks.some(
      (chunk) =>
        chunk.language === lesson.language && normalizeKey(chunk.text) === normalizeKey(lookup.word),
    );
    addChunk({
      text: lookup.word,
      meaning,
      meaningEn,
      language: lesson.language,
      source: lesson.title,
      sourceId: lesson.id,
    });
    pushToast(
      existed
        ? L('这个词已经在语块本里了', 'Already in your phrasebook')
        : L('已加入语块本', 'Saved to your phrasebook'),
      existed ? 'info' : 'success',
    );
  };

  const savePhrase = (text: string, meaning: LocalizedText, example?: string) => {
    const existed = chunks.some(
      (chunk) =>
        chunk.language === lesson.language && normalizeKey(chunk.text) === normalizeKey(text),
    );
    addChunk({
      text,
      meaning: localized(meaning, locale),
      meaningEn: meaning.en || undefined,
      example,
      language: lesson.language,
      source: lesson.title,
      sourceId: lesson.id,
    });
    pushToast(
      existed
        ? L('这个语块已经在语块本里了', 'Already in your phrasebook')
        : L('已加入语块本', 'Saved to your phrasebook'),
      existed ? 'info' : 'success',
    );
  };

  const finishLesson = () => {
    // Read the live store so a rapid double-click can never award the lesson twice.
    const live = useAppStore.getState();
    const already =
      live.progress.completedLessonIds.includes(lesson.id) ||
      Boolean(live.progress.lessonProgress[lesson.id]?.completedAt);
    if (already) {
      pushToast(L('这一课已经完成了', 'This lesson is already complete'), 'info');
      return;
    }
    let added = 0;
    for (const phrase of lesson.keyPhrases) {
      const existed = live.chunks.some(
        (chunk) =>
          chunk.language === lesson.language && normalizeKey(chunk.text) === normalizeKey(phrase.text),
      );
      if (!existed) added += 1;
      addChunk({
        text: phrase.text,
        meaning: localized(phrase.meaning, locale),
        meaningEn: phrase.meaning.en || undefined,
        example: phrase.example,
        language: lesson.language,
        source: lesson.title,
        sourceId: lesson.id,
      });
    }
    completeLesson(lesson.id, total, lesson.durationMin);
    recordActivity({ minutes: lesson.durationMin });
    setPlaying(false);
    pushToast(
      added > 0
        ? L(
            `本课完成 · ${added} 个语块已收入语块本`,
            `Lesson complete · ${added} ${added === 1 ? 'phrase' : 'phrases'} saved to your phrasebook`,
          )
        : L('本课完成 · 今天的学习又厚了一点', 'Lesson complete · today’s learning is a little richer'),
      'success',
    );
  };

  /* -------------------------------- effects ------------------------------ */

  // 1. Resolve audio URLs (blob URLs from an installed pack, or static streaming URLs).
  useEffect(() => {
    let cancelled = false;
    let resolved: ResolvedLessonAudio | null = null;
    setAudioLoading(true);
    setAudio(null);
    resolveLessonAudio(lesson, installedPacks)
      .then((next) => {
        if (cancelled) {
          next.revoke();
          return;
        }
        resolved = next;
        setAudio(next);
        setAudioLoading(false);
      })
      .catch(() => {
        if (cancelled) return;
        setAudioLoading(false);
        setAudioError(true);
      });
    return () => {
      cancelled = true;
      const el = audioRef.current;
      if (el) {
        try {
          el.pause();
        } catch {
          // ignore
        }
      }
      if (resolved) resolved.revoke();
    };
  }, [lesson, installedPacks]);

  // 2. Swap the source whenever the line (or the resolved audio) changes.
  //    `playing` is read from this render's closure on purpose: when the line changes
  //    during playback we want the new line to pick up immediately.
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !audio) return;
    const src = audio.urls[current];
    setCurrentTime(0);
    setDuration(0);
    setAudioBlocked(false);
    setAudioError(false);
    setEnded(false);
    if (!src) return;
    el.src = src;
    el.load();
    el.defaultPlaybackRate = rate;
    el.playbackRate = rate;
    if (playing) {
      const promise = el.play();
      if (promise) {
        promise.catch((error: unknown) => {
          // A slow rejection from an old source must not mark the new line as broken.
          if (el.getAttribute('src') !== src) return;
          handlePlayError(error);
        });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audio, current]);

  // 3. Resume / pause the <audio> element when the intent changes.
  useEffect(() => {
    const el = audioRef.current;
    if (!el || !audio) return;
    if (playing) {
      if (audioError) return; // the speech fallback effect below takes over
      if (el.paused) {
        const expected = audio.urls[current];
        const promise = el.play();
        if (promise) {
          promise.catch((error: unknown) => {
            if (el.getAttribute('src') !== expected) return;
            handlePlayError(error);
          });
        }
      }
    } else {
      el.pause();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  // 4. Keep the playback speed in sync.
  useEffect(() => {
    const el = audioRef.current;
    if (!el) return;
    el.defaultPlaybackRate = rate;
    el.playbackRate = rate;
  }, [rate]);

  // 5. Speech fallback: if the audio for this line cannot play, read it with TTS.
  useEffect(() => {
    if (!audioError || !playing) return;
    if (!speechAvailable) {
      setPlaying(false);
      return;
    }
    const token = ttsTokenRef.current + 1;
    ttsTokenRef.current = token;
    const lineIndex = currentRef.current;
    ttsActiveRef.current = true;
    setTtsActive(true);
    setCurrentTime(0);
    const line = lesson.segments[currentRef.current] ?? lesson.segments[0];
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const baseRate = settings.speech.rate || 1;
    void speakText(line.text, {
      accent,
      settings,
      rate: Math.min(1.8, Math.max(0.5, baseRate * rate)),
    })
      .then(() => {
        if (ttsTokenRef.current !== token) return;
        if (currentRef.current !== lineIndex) return;
        ttsActiveRef.current = false;
        setTtsActive(false);
        const elapsed =
          (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt;
        // If speech resolved in a blink, no voice was actually available; don't gallop.
        if (elapsed < 320) {
          setPlaying(false);
          return;
        }
        advanceAfterEnd();
      })
      .catch(() => {
        if (ttsTokenRef.current !== token) return;
        if (currentRef.current !== lineIndex) return;
        ttsActiveRef.current = false;
        setTtsActive(false);
        setPlaying(false);
      });
    return () => {
      if (ttsTokenRef.current === token) ttsTokenRef.current += 1;
      ttsActiveRef.current = false;
      setTtsActive(false);
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [audioError, playing, current, ttsNonce, rate]);

  // 6. A soft, estimated progress bar while speech fallback is doing the reading.
  useEffect(() => {
    if (!ttsActive) return;
    const id = window.setInterval(() => {
      setCurrentTime((value) => Math.min(fallbackDuration, value + 0.25));
    }, 250);
    return () => window.clearInterval(id);
  }, [ttsActive, fallbackDuration]);

  // 7. Persist the active line whenever it moves (not on first paint).
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (current < total) setLessonProgress(lesson.id, current);
  }, [current, lesson.id, total, setLessonProgress]);

  // 8. Gently bring the active transcript line into view as playback advances.
  useEffect(() => {
    if (prevScrollCurrent.current === current) return;
    prevScrollCurrent.current = current;
    if (!playingRef.current || mode === 'off') return;
    const node = segRefs.current[current];
    if (!node) return;
    const reduce =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    node.scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' });
  }, [current, mode]);

  // 9. Close the mobile sheet if we grow into the desktop two-column layout.
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(COMPACT_QUERY);
    const onChange = () => {
      if (!media.matches) setSheetOpen(false);
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, []);

  // 10. Lock page scroll + support Escape while the word sheet is open.
  useEffect(() => {
    if (!sheetOpen || typeof document === 'undefined') return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSheetOpen(false);
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener('keydown', onKey);
    };
  }, [sheetOpen]);

  // 11. Unmount: stop every sound, cancel pending lookups, invalidate tokens.
  useEffect(() => {
    return () => {
      const el = audioRef.current;
      if (el) {
        try {
          el.pause();
          el.removeAttribute('src');
          el.load();
        } catch {
          // ignore
        }
      }
      ttsTokenRef.current += 1;
      ttsActiveRef.current = false;
      lookupTokenRef.current += 1;
      aiTokenRef.current += 1;
      aiAbortRef.current?.abort();
      stopSpeaking();
    };
  }, []);

  /* ------------------------------ shared props --------------------------- */

  const lookupPanelProps: LookupPanelProps = {
    lesson,
    locale,
    L,
    lookup,
    ai,
    suggestions,
    currentLine: current,
    hasAi,
    savedWord,
    onSelectWord: selectWord,
    onPronounce: pronounce,
    onSaveWord: saveLookupWord,
    onExplain: runExplain,
    onCancelExplain: cancelExplain,
  };

  /* --------------------------------- render ------------------------------ */

  return (
    <div className="player-page">
      <header className="player-head">
        <div className="player-head__top">
          <Link to="/library" className="player-back">
            <ArrowLeft size={15} aria-hidden="true" />
            {L('返回内容库', 'Back to the library')}
          </Link>
          <div className="player-head__status">
            {completed ? (
              <span className="player-status player-status--done">
                <CheckCircle2 size={13} aria-hidden="true" />
                {L('已完成', 'Completed')}
              </span>
            ) : savedSegment > 0 && savedSegment < total ? (
              <span className="player-status">
                <BookOpen size={13} aria-hidden="true" />
                {L(`上次听到第 ${savedSegment + 1} 句`, `Resume at line ${savedSegment + 1}`)}
              </span>
            ) : null}
            <AudioStatusChip state={audioState} L={L} />
          </div>
        </div>

        <div className="player-head__kicker">
          <span className="player-type">
            <TypeIcon size={14} aria-hidden="true" />
            {localized(typeDef.label, locale)}
          </span>
          <span className="player-head__meta-item">
            <GraduationCap size={14} aria-hidden="true" />
            {LEVEL_LABELS[lesson.level][locale]}
          </span>
          <span className="player-head__dot" aria-hidden="true" />
          <span className="player-head__meta-item">
            <Clock size={14} aria-hidden="true" />
            {lesson.durationMin} {L('分钟', 'min')}
          </span>
          <span className="player-head__dot" aria-hidden="true" />
          <span className="player-head__meta-item">
            <ListMusic size={14} aria-hidden="true" />
            {L(`${total} 句`, `${total} lines`)}
          </span>
          <span className="player-head__dot" aria-hidden="true" />
          <span className="player-head__meta-item">
            <AudioLines size={14} aria-hidden="true" />
            {accent.label[locale]}
          </span>
        </div>

        <h1 className="display player-head__title">{lesson.title}</h1>
        <p className="player-head__subtitle" lang={uiLangTag}>
          {localized(lesson.subtitle, locale)}
        </p>
        <p className="player-head__summary" lang={uiLangTag}>
          {localized(lesson.summary, locale)}
        </p>
        <div className="player-head__topics">
          {lesson.topics.map((topic) => (
            <span key={topic} className="player-tag">
              #{localized(TOPIC_MAP[topic].label, locale)}
            </span>
          ))}
        </div>
      </header>

      <div className="player-layout">
        <div className="player-main">
          <section className="player-deck" aria-label={L('播放器', 'Lesson player')}>
            <div className={`player-stage ${mode === 'off' ? 'player-stage--focus' : ''}`}>
              <Artwork variant={lesson.art} playing={playing} />
              <div className="player-stage__scrim" aria-hidden="true" />
              <div className="player-stage__top">
                <span className="player-stage__pill">
                  <TypeIcon size={13} aria-hidden="true" />
                  {localized(typeDef.label, locale)}
                </span>
                <span
                  className="player-stage__pill player-stage__pill--count"
                  aria-label={L(`第 ${current + 1} 句，共 ${total} 句`, `Line ${current + 1} of ${total}`)}
                >
                  {pad2(current + 1)} / {pad2(total)}
                </span>
                {playing ? (
                  <span className="player-stage__live">
                    <Waveform bars={4} />
                    {ttsActive ? L('朗读中', 'Reading') : L('播放中', 'On air')}
                  </span>
                ) : null}
              </div>

              {mode === 'off' ? (
                <div className="player-stage__focus">
                  <EyeOff size={15} aria-hidden="true" />
                  {L('专注听 · 字幕已关闭', 'Listening focus · captions off')}
                </div>
              ) : (
                <div className="player-stage__caption">
                  {showsSpeaker || segment.speaker ? (
                    <span
                      className={`player-stage__speaker ${segment.speaker === 'B' ? 'is-b' : ''}`}
                      lang={uiLangTag}
                    >
                      {speakerLabel(segment.speaker)}
                    </span>
                  ) : null}
                  <p className="player-stage__line" lang={targetLangTag}>
                    {segment.text}
                  </p>
                  {mode === 'bilingual' && activeTranslation ? (
                    <p className="player-stage__translation" lang={uiLangTag}>
                      {activeTranslation}
                    </p>
                  ) : null}
                </div>
              )}
            </div>

            <div className="player-captionbar">
              <span className="player-captionbar__label">
                <Captions size={15} aria-hidden="true" />
                {L('字幕', 'Captions')}
              </span>
              <div className="segmented player-mode" role="group" aria-label={L('字幕模式', 'Caption mode')}>
                {(['off', 'target', 'bilingual'] as SubtitleMode[]).map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={`segmented__btn ${mode === option ? 'segmented__btn--active' : ''}`}
                    aria-pressed={mode === option}
                    onClick={() => setMode(option)}
                  >
                    {option === 'off' ? L('无字幕', 'Off') : option === 'target' ? targetLabel : L('双语', 'Bilingual')}
                  </button>
                ))}
              </div>
              <span className="player-captionbar__hint" aria-live="polite">
                {mode === 'off'
                  ? L('原文已收起，专心用耳朵', 'Text tucked away — just listen')
                  : mode === 'bilingual'
                    ? L('原文 + 译文', 'Target + translation')
                    : L(`只显示${targetLabel}原文`, `${targetLabel} only`)}
              </span>
            </div>

            <div className="player-transport">
              <div className="player-transport__scrub">
                <span className="player-transport__time" aria-hidden="true">
                  {formatClock(currentTime)}
                </span>
                <input
                  type="range"
                  className="player-range"
                  min={0}
                  max={rangeMax}
                  step={0.05}
                  value={rangeValue}
                  onChange={(event) => seekTo(Number(event.target.value))}
                  disabled={audioError || shownDuration <= 0}
                  aria-label={L('播放进度', 'Playback position')}
                  aria-valuetext={L(
                    `${formatClock(currentTime)} / ${formatClock(shownDuration)}`,
                    `${formatClock(currentTime)} of ${formatClock(shownDuration)}`,
                  )}
                  style={{ '--p': `${rangePercent}%` } as CSSProperties}
                />
                <span className="player-transport__time" aria-hidden="true">
                  {audioError ? `~${formatClock(shownDuration)}` : formatClock(shownDuration)}
                </span>
              </div>

              <div className="player-transport__row">
                <div className="player-transport__main">
                  <button
                    type="button"
                    className="player-ctl"
                    onClick={replayCurrent}
                    aria-label={L('重播本句', 'Replay this line')}
                    title={L('重播本句', 'Replay this line')}
                  >
                    <RotateCcw size={17} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="player-ctl"
                    onClick={prevLine}
                    disabled={current === 0}
                    aria-label={L('上一句', 'Previous line')}
                    title={L('上一句', 'Previous line')}
                  >
                    <SkipBack size={19} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="player-play"
                    onClick={togglePlay}
                    disabled={audioLoading}
                    aria-label={playing ? L('暂停', 'Pause') : L('播放', 'Play')}
                    aria-busy={audioLoading}
                    title={playing ? L('暂停', 'Pause') : L('播放', 'Play')}
                  >
                    {audioLoading ? (
                      <LoaderCircle className="player-spin" size={22} aria-hidden="true" />
                    ) : playing ? (
                      <Pause size={23} fill="currentColor" aria-hidden="true" />
                    ) : (
                      <Play size={23} fill="currentColor" aria-hidden="true" style={{ marginLeft: 2 }} />
                    )}
                  </button>
                  <button
                    type="button"
                    className="player-ctl"
                    onClick={nextLine}
                    disabled={current >= total - 1}
                    aria-label={L('下一句', 'Next line')}
                    title={L('下一句', 'Next line')}
                  >
                    <SkipForward size={19} aria-hidden="true" />
                  </button>
                  <div className="player-transport__now">
                    <span className="player-transport__seg">
                      {L(`第 ${current + 1} / ${total} 句`, `Line ${current + 1} of ${total}`)}
                    </span>
                    <span className="player-transport__hint">
                      {ttsActive
                        ? L('语音朗读中', 'Reading aloud')
                        : audioError
                          ? L('语音朗读模式', 'Speech mode')
                          : audio?.offline
                            ? L('离线音频', 'Offline audio')
                            : L('在线音频', 'Streaming audio')}
                    </span>
                  </div>
                </div>

                <div className="player-speed" role="group" aria-label={L('播放速度', 'Playback speed')}>
                  {SPEEDS.map((speed) => (
                    <button
                      key={speed}
                      type="button"
                      className={`player-speed__btn ${rate === speed ? 'is-active' : ''}`}
                      aria-pressed={rate === speed}
                      onClick={() => setRate(speed)}
                      title={L(`${speed} 倍速`, `${speed}× speed`)}
                    >
                      {speed}×
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {offlineHint || audioError || audioBlocked ? (
              <div className="player-notices" role="status" aria-live="polite">
                {offlineHint ? (
                  <div className="player-notice player-notice--warn">
                    <WifiOff size={15} aria-hidden="true" />
                    <span>
                      {L(
                        '当前离线，这节课的音频还没有下载。播放时会先尝试设备语音朗读；安装离线包后就能离线听原声。',
                        'You’re offline and this lesson’s audio isn’t downloaded. Playback will try device speech; install the offline pack to hear the original voices offline.',
                      )}{' '}
                      <Link to="/offline" className="player-notice__link">
                        {L('去离线包', 'Get the pack')} →
                      </Link>
                    </span>
                  </div>
                ) : null}
                {audioError ? (
                  <div className="player-notice player-notice--info">
                    <Info size={15} aria-hidden="true" />
                    <span>
                      {speechAvailable
                        ? ttsActive
                          ? L(
                              '原声音频没能加载，正在用设备语音为你朗读这一句。',
                              'The original audio couldn’t load — reading this line with device speech instead.',
                            )
                          : L(
                              '原声音频没能加载。点播放会用设备语音朗读这一句。',
                              'The original audio couldn’t load. Press play to hear this line with device speech.',
                            )
                        : L(
                            '原声音频没能加载，这个环境也没有可用的语音朗读。请检查网络，或安装离线包后离线收听。',
                            'The audio couldn’t load and device speech isn’t available here. Check your connection, or install the offline pack.',
                          )}
                      {!speechAvailable ? (
                        <>
                          {' '}
                          <Link to="/offline" className="player-notice__link">
                            {L('去离线包', 'Get the pack')} →
                          </Link>
                        </>
                      ) : null}
                    </span>
                  </div>
                ) : null}
                {audioBlocked ? (
                  <div className="player-notice player-notice--info">
                    <Info size={15} aria-hidden="true" />
                    <span>
                      {L(
                        '浏览器拦截了自动播放，再点一次播放键就好。',
                        'Your browser blocked autoplay — tap play once more.',
                      )}
                    </span>
                  </div>
                ) : null}
              </div>
            ) : null}

            {ended ? (
              <div className="player-endcap" role="status">
                <span className="player-endcap__icon" aria-hidden="true">
                  <Sparkles size={18} />
                </span>
                <div className="player-endcap__copy">
                  <strong>
                    {completed
                      ? L('这一课已经收进你的记录。', 'This lesson is already in your log.')
                      : L('最后一句也听完了。', 'That was the last line.')}
                  </strong>
                  <p>
                    {completed
                      ? L(
                          '想再听一遍，随时可以重播；语块已经留在语块本里。',
                          'Replay any line whenever you like — the phrases are already saved.',
                        )
                      : L(
                          '把它收进今天的学习记录，顺手把本课的重点语块存进语块本。',
                          'Save it to today’s rhythm and tuck this lesson’s key phrases into your phrasebook.',
                        )}
                  </p>
                </div>
                {completed ? (
                  <span className="player-endcap__done">
                    <CheckCircle2 size={15} aria-hidden="true" />
                    {L('已完成', 'Completed')}
                  </span>
                ) : (
                  <button type="button" className="btn btn--accent btn--sm" onClick={finishLesson}>
                    <CheckCircle2 size={15} aria-hidden="true" />
                    {L('完成本课', 'Finish lesson')}
                  </button>
                )}
              </div>
            ) : null}
          </section>

          <section className="player-transcript" aria-labelledby="player-transcript-title">
            <div className="player-transcript__head">
              <span id="player-transcript-title" className="eyebrow">
                <Headphones size={14} aria-hidden="true" />
                {L('逐句听读 · TRANSCRIPT', 'TRANSCRIPT · FOLLOW ALONG')}
              </span>
              <span className="player-transcript__hint">
                <MousePointerClick size={14} aria-hidden="true" />
                {mode === 'off'
                  ? L('字幕关闭时，原文会暂时收起', 'With captions off, the script is tucked away')
                  : L(
                      '点句子跳转播放 · 点任意单词查它在句中的意思',
                      'Click a line to play it · click any word for its meaning here',
                    )}
              </span>
            </div>

            {mode === 'off' ? (
              <div className="player-focus">
                <span className="player-focus__icon" aria-hidden="true">
                  <Headphones size={26} />
                </span>
                <div className="player-focus__copy">
                  <h3 className="display">{L('专注听，先不看字。', 'Just listen — no reading yet.')}</h3>
                  <p>
                    {L(
                      '原文已经收起。先让耳朵认一认节奏和连读，听完这一句，再回来对一对字。',
                      'The script is tucked away. Let your ear catch the rhythm first — then come back and check the words.',
                    )}
                  </p>
                </div>
                <button type="button" className="btn btn--secondary" onClick={() => setMode('bilingual')}>
                  <Eye size={16} aria-hidden="true" />
                  {L('显示原文', 'Show transcript')}
                </button>
              </div>
            ) : (
              <ol className="player-seglist">
                {lesson.segments.map((item, index) => {
                  const isActive = index === current;
                  const showSpeaker = showsSpeaker || Boolean(item.speaker);
                  const translation = translationFor(item, lesson.language, locale);
                  const glossKeys = glossaryKeys[index] ?? [];
                  return (
                    <li
                      key={index}
                      ref={(node) => {
                        segRefs.current[index] = node;
                      }}
                      className={`player-seg ${isActive ? 'is-active' : ''}`}
                      onClick={(event) => {
                        const target = event.target as HTMLElement;
                        if (target.closest('button, a, .player-seg__note')) return;
                        jumpTo(index);
                      }}
                    >
                      <button
                        type="button"
                        className="player-seg__num"
                        onClick={(event) => {
                          event.stopPropagation();
                          jumpTo(index);
                        }}
                        aria-label={L(`播放第 ${index + 1} 句`, `Play line ${index + 1}`)}
                        aria-current={isActive ? 'true' : undefined}
                        title={L('跳到这一句并播放', 'Jump to this line and play')}
                      >
                        {pad2(index + 1)}
                      </button>
                      <div className="player-seg__body">
                        <div className="player-seg__meta">
                          {showSpeaker ? (
                            <span
                              className={`player-speaker ${
                                item.speaker === 'B'
                                  ? 'player-speaker--b'
                                  : item.speaker === 'A'
                                    ? 'player-speaker--a'
                                    : 'player-speaker--narrator'
                              }`}
                              lang={uiLangTag}
                            >
                              {speakerLabel(item.speaker)}
                            </span>
                          ) : null}
                          {isActive ? (
                            <span className="player-seg__now">
                              {playing ? L('正在播放', 'Now playing') : L('当前句', 'Current line')}
                              {playing ? (
                                <span className="player-seg__wave" aria-hidden="true">
                                  <Waveform bars={3} />
                                </span>
                              ) : null}
                            </span>
                          ) : null}
                        </div>

                        <p className="player-seg__text" lang={targetLangTag}>
                          {tokens[index].map((token, tokenIndex) => {
                            if (!token.lookupable) {
                              return <span key={`${index}-${tokenIndex}`}>{token.text}</span>;
                            }
                            const lower = token.text.toLowerCase();
                            const hasGloss =
                              lower.length >= 2 &&
                              glossKeys.some((key) => key.toLowerCase().includes(lower));
                            const isSelected =
                              lookup?.segmentIndex === index &&
                              normalizeKey(lookup.word) === normalizeKey(token.text);
                            return (
                              <button
                                key={`${index}-${tokenIndex}`}
                                type="button"
                                className={`player-word ${hasGloss ? 'player-word--gloss' : ''} ${
                                  isSelected ? 'is-selected' : ''
                                }`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  selectWord(token.text, index);
                                }}
                                aria-pressed={isSelected}
                                title={L(`查「${token.text}」`, `Look up “${token.text}”`)}
                              >
                                {token.text}
                              </button>
                            );
                          })}
                        </p>

                        {mode === 'bilingual' && translation ? (
                          <p className="player-seg__translation" lang={uiLangTag}>
                            {translation}
                          </p>
                        ) : null}

                        {item.note ? (
                          <div className="player-seg__note">
                            <Lightbulb size={13} aria-hidden="true" />
                            <span lang={uiLangTag}>{localized(item.note, locale)}</span>
                          </div>
                        ) : null}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>

        <aside ref={railRef} className="player-rail" aria-label={L('学习工具', 'Study tools')}>
          <section className="player-panel player-rail__lookup" aria-label={L('点词查义', 'Word lookup')}>
            <LookupPanel {...lookupPanelProps} />
          </section>

          <section className="player-panel player-chunks" aria-labelledby="player-chunks-title">
            <div className="player-panel__head">
              <div>
                <span className="eyebrow">
                  <Bookmark size={13} aria-hidden="true" />
                  {L('语块 · KEY PHRASES', 'KEY PHRASES · TAKE THEM WITH YOU')}
                </span>
                <h2 id="player-chunks-title" className="player-panel__title">
                  {L('把好句子带走。', 'Take the good lines with you.')}
                </h2>
              </div>
              <span className="player-panel__count" aria-hidden="true">
                {lesson.keyPhrases.length}
              </span>
            </div>
            <ul className="player-chunklist">
              {lesson.keyPhrases.map((phrase, index) => {
                const saved = chunks.some(
                  (chunk) =>
                    chunk.language === lesson.language &&
                    normalizeKey(chunk.text) === normalizeKey(phrase.text),
                );
                return (
                  <li key={index} className="player-chunk">
                    <div className="player-chunk__top">
                      <p className="player-chunk__text" lang={targetLangTag}>
                        {phrase.text}
                      </p>
                      <div className="player-chunk__tools">
                        <button
                          type="button"
                          className="player-iconbtn"
                          onClick={() => pronounce(phrase.text)}
                          aria-label={L(`朗读：${phrase.text}`, `Say: ${phrase.text}`)}
                          title={L('朗读', 'Say it')}
                        >
                          <Volume2 size={15} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className={`player-iconbtn ${saved ? 'is-saved' : ''}`}
                          onClick={() => savePhrase(phrase.text, phrase.meaning, phrase.example)}
                          aria-label={
                            saved
                              ? L(`已收藏：${phrase.text}`, `Saved: ${phrase.text}`)
                              : L(`收藏到语块本：${phrase.text}`, `Save to phrasebook: ${phrase.text}`)
                          }
                          aria-pressed={saved}
                          title={saved ? L('已在语块本', 'In your phrasebook') : L('收藏到语块本', 'Save to phrasebook')}
                        >
                          {saved ? (
                            <BookmarkCheck size={15} aria-hidden="true" />
                          ) : (
                            <BookmarkPlus size={15} aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>
                    <p className="player-chunk__meaning" lang={uiLangTag}>
                      {localized(phrase.meaning, locale)}
                    </p>
                    {phrase.example ? (
                      <p className="player-chunk__example" lang={targetLangTag}>
                        <span className="player-chunk__eg">{L('例', 'e.g.')}</span>
                        {phrase.example}
                      </p>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            <p className="player-chunks__foot">
              <Info size={12} aria-hidden="true" />
              <span>
                {L(
                  `完成本课时，这 ${lesson.keyPhrases.length} 个语块会自动收入语块本。`,
                  `Finishing the lesson files all ${lesson.keyPhrases.length} of these into your phrasebook.`,
                )}
              </span>
            </p>
          </section>

          {notes.length ? (
            <section className="player-panel player-notes" aria-labelledby="player-notes-title">
              <div className="player-panel__head">
                <div>
                  <span className="eyebrow">
                    <Lightbulb size={13} aria-hidden="true" />
                    {L('语言手记 · NOTES', 'NOTES · THE SMALL PRINT')}
                  </span>
                  <h2 id="player-notes-title" className="player-panel__title">
                    {L('藏在句子里的细节。', 'The details hidden in the lines.')}
                  </h2>
                </div>
                <span className="player-panel__count" aria-hidden="true">
                  {notes.length}
                </span>
              </div>
              <ul className="player-notelist">
                {notes.map(({ segment: noted, index }) => (
                  <li key={index}>
                    <button type="button" className="player-note" onClick={() => jumpTo(index)}>
                      <span className="player-note__no" aria-hidden="true">
                        {pad2(index + 1)}
                      </span>
                      <span className="player-note__body">
                        <span className="player-note__text" lang={uiLangTag}>
                          {localized(noted.note, locale)}
                        </span>
                        <span className="player-note__go">
                          {L('跳到这句', 'Jump to line')}
                          <ArrowRight size={12} aria-hidden="true" />
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="player-panel player-finish" aria-labelledby="player-finish-title">
            <div className="player-finish__top">
              <div>
                <span className="eyebrow">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  {L('今日进度 · YOUR PROGRESS', 'YOUR PROGRESS · TODAY')}
                </span>
                <h2 id="player-finish-title" className="player-panel__title">
                  {completed
                    ? L('这一课，学完了。', 'Lesson complete.')
                    : L('把这一课收进今天。', 'Make it count today.')}
                </h2>
              </div>
              <ProgressRing
                value={progressPercent}
                size={56}
                stroke={4}
                color="var(--gold)"
                track="rgba(248, 242, 228, 0.18)"
                label={L(`已完成 ${progressPercent}%`, `${progressPercent}% complete`)}
              >
                {completed ? (
                  <Check size={20} aria-hidden="true" />
                ) : (
                  <span className="player-finish__pct">{progressPercent}%</span>
                )}
              </ProgressRing>
            </div>

            <div className="player-finish__meta">
              <span>{L(`已听 ${listened} / ${total} 句`, `${listened} of ${total} lines`)}</span>
              <span aria-hidden="true">·</span>
              <span>
                {lesson.durationMin} {L('分钟', 'min')}
              </span>
              <span aria-hidden="true">·</span>
              <span>{L('计入今日时长', 'counts toward today')}</span>
            </div>
            <div className="progress">
              <div className="progress__bar" style={{ width: `${progressPercent}%` }} />
            </div>

            {completed ? (
              <div className="player-finish__done">
                <CheckCircle2 size={17} aria-hidden="true" />
                <div>
                  <strong>{L('已完成', 'Completed')}</strong>
                  <span>
                    {lessonState?.completedAt
                      ? L(
                          `${formatMonthDay(locale, lessonState.completedAt)} 完成 · 已计入当天记录`,
                          `Completed ${formatMonthDay(locale, lessonState.completedAt)} · added to that day`,
                        )
                      : L('已计入今天的学习记录', 'Added to today’s rhythm')}
                  </span>
                </div>
              </div>
            ) : (
              <>
                <p className="player-finish__copy">
                  {L(
                    `听完之后点一下：本课的 ${lesson.keyPhrases.length} 个重点语块会一起存进语块本，${lesson.durationMin} 分钟也会计入今天的学习时长。`,
                    `When you’re ready: all ${lesson.keyPhrases.length} key phrases are saved to your phrasebook, and ${lesson.durationMin} minutes count toward today’s rhythm.`,
                  )}
                </p>
                <button
                  type="button"
                  className="btn btn--on-dark btn--block player-finish__btn"
                  onClick={finishLesson}
                >
                  <CheckCircle2 size={17} aria-hidden="true" />
                  {L('完成本课', 'Finish lesson')}
                </button>
              </>
            )}

            {nextLesson ? (
              <Link to={`/library/${nextLesson.id}`} className="player-next">
                <span className="player-next__label">{L('下一课 · UP NEXT', 'UP NEXT')}</span>
                <span className="player-next__title">{nextLesson.title}</span>
                <span className="player-next__meta">
                  {nextLesson.level} · {nextLesson.durationMin} {L('分钟', 'min')}
                  <ArrowRight size={13} aria-hidden="true" />
                </span>
              </Link>
            ) : null}

            <Link to="/library" className="player-finish__all">
              <LibraryBig size={14} aria-hidden="true" />
              {L('回到内容库', 'Back to the library')}
            </Link>
          </section>
        </aside>
      </div>

      <audio
        ref={audioRef}
        preload="metadata"
        className="sr-only"
        aria-hidden="true"
        onTimeUpdate={(event) => setCurrentTime(event.currentTarget.currentTime || 0)}
        onLoadedMetadata={(event) => {
          const el = event.currentTarget;
          setDuration(Number.isFinite(el.duration) ? el.duration : 0);
          el.defaultPlaybackRate = rate;
          el.playbackRate = rate;
        }}
        onDurationChange={(event) => {
          const el = event.currentTarget;
          setDuration(Number.isFinite(el.duration) ? el.duration : 0);
        }}
        onEnded={(event) => {
          if (audioError) return;
          if (event.currentTarget.getAttribute('src') !== audio?.urls[currentRef.current]) return;
          advanceAfterEnd();
        }}
        onError={(event) => {
          if (!audio) return;
          if (event.currentTarget.getAttribute('src') !== audio.urls[currentRef.current]) return;
          setAudioError(true);
        }}
      />

      {sheetOpen && lookup
        ? createPortal(
            <div
              className="player-sheet"
              role="dialog"
              aria-modal="true"
              aria-label={L('词语释义', 'Word lookup')}
            >
              <button
                type="button"
                className="player-sheet__scrim"
                onClick={() => setSheetOpen(false)}
                aria-label={L('关闭释义', 'Close word lookup')}
                tabIndex={-1}
              />
              <div className="player-sheet__panel">
                <span className="player-sheet__grab" aria-hidden="true" />
                <button
                  type="button"
                  className="player-sheet__close"
                  onClick={() => setSheetOpen(false)}
                  aria-label={L('关闭释义', 'Close word lookup')}
                  autoFocus
                >
                  <X size={18} aria-hidden="true" />
                </button>
                <div className="player-sheet__scroll">
                  <LookupPanel {...lookupPanelProps} />
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Audio status chip                                                           */
/* -------------------------------------------------------------------------- */

function AudioStatusChip({
  state,
  L,
}: {
  state: AudioState;
  L: (zh: string, en: string) => string;
}) {
  let icon: ReactNode;
  let label: string;
  let tone = '';
  switch (state) {
    case 'speech':
      icon = <AudioLines size={13} aria-hidden="true" />;
      label = L('语音朗读', 'Speech mode');
      tone = 'player-status--speech';
      break;
    case 'loading':
      icon = <LoaderCircle className="player-spin" size={13} aria-hidden="true" />;
      label = L('准备音频…', 'Preparing audio…');
      break;
    case 'offline':
      icon = <HardDriveDownload size={13} aria-hidden="true" />;
      label = L('离线音频', 'Offline audio');
      tone = 'player-status--offline';
      break;
    case 'missing':
      icon = <WifiOff size={13} aria-hidden="true" />;
      label = L('音频未下载', 'Audio not downloaded');
      tone = 'player-status--missing';
      break;
    default:
      icon = <CloudDownload size={13} aria-hidden="true" />;
      label = L('在线音频', 'Streaming audio');
  }
  return (
    <span className={`player-status ${tone}`}>
      {icon}
      {label}
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Word lookup panel                                                           */
/* -------------------------------------------------------------------------- */

function LookupPanel({
  lesson,
  locale,
  L,
  lookup,
  ai,
  suggestions,
  currentLine,
  hasAi,
  savedWord,
  onSelectWord,
  onPronounce,
  onSaveWord,
  onExplain,
  onCancelExplain,
}: LookupPanelProps) {
  const targetLang = targetTag(lesson.language);
  const uiLang = locale === 'zh' ? 'zh-CN' : 'en';

  if (!lookup) {
    return (
      <div className="player-lookup">
        <div className="player-panel__head">
          <div>
            <span className="eyebrow">
              <BookOpen size={13} aria-hidden="true" />
              {L('点词查义 · WORD LOOKUP', 'WORD LOOKUP · RIGHT HERE')}
            </span>
            <h2 className="player-panel__title">
              {L('这个词，在这句话里。', 'What it means, right here.')}
            </h2>
          </div>
        </div>
        <div className="player-lookup__empty">
          <span className="player-lookup__empty-icon" aria-hidden="true">
            <BookOpen size={20} />
          </span>
          <p className="player-lookup__empty-title">
            {L(
              '点任意一个词，看看它在这句话里的意思。',
              'Tap any word to see what it means in this line.',
            )}
          </p>
          {suggestions.length ? (
            <div className="player-lookup__suggest">
              <span className="player-lookup__suggest-label">
                {L('这一句里值得看看的词', 'Worth a closer look in this line')}
              </span>
              <div className="player-lookup__suggest-list">
                {suggestions.map((word) => (
                  <button
                    key={word}
                    type="button"
                    className="player-suggest"
                    onClick={() => onSelectWord(word, currentLine)}
                  >
                    {word}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          <p className="player-lookup__hint">
            <Info size={13} aria-hidden="true" />
            <span>
              {L(
                '查过的词可以收藏到语块本，之后在复习页里再见。',
                'Save a word to your phrasebook and you’ll meet it again in Review.',
              )}
            </span>
          </p>
        </div>
      </div>
    );
  }

  const source = lesson.segments[lookup.segmentIndex] ?? lesson.segments[0];
  const local = lookup.local;
  const result = lookup.result;
  const phonetic = local.local[0]?.phonetic || result?.phonetic || result?.external?.phonetic;
  const contextual = local.contextual ? localized(local.contextual, locale) : '';
  const localSenses = local.local.flatMap((entry) => entry.senses).slice(0, 3);
  const externalEntries = (result?.external?.entries ?? []).slice(0, 4);
  const isChinese = lesson.language === 'zh';
  const externalSource =
    result?.external?.source === 'wiktionary' ? 'Wiktionary' : 'dictionaryapi.dev';
  const externalCount = result?.external?.entries?.length ?? 0;

  return (
    <div className="player-lookup">
      <div className="player-panel__head">
        <div>
          <span className="eyebrow">
            <BookOpen size={13} aria-hidden="true" />
            {L('点词查义 · WORD LOOKUP', 'WORD LOOKUP · RIGHT HERE')}
          </span>
          <h2 className="player-panel__title">
            {L('这个词，在这句话里。', 'What it means, right here.')}
          </h2>
        </div>
      </div>

      <div className="player-lookup__word">
        <div className="player-lookup__wordline">
          <h3 className="player-lookup__wordtext" lang={targetLang}>
            {lookup.word}
          </h3>
          {phonetic ? <span className="player-lookup__phonetic">{phonetic}</span> : null}
        </div>
        <div className="player-lookup__actions">
          <button
            type="button"
            className="player-mini"
            onClick={() => onPronounce(lookup.word)}
            aria-label={L(`朗读：${lookup.word}`, `Pronounce: ${lookup.word}`)}
          >
            <Volume2 size={14} aria-hidden="true" />
            {L('发音', 'Say it')}
          </button>
          <button
            type="button"
            className={`player-mini ${savedWord ? 'is-saved' : ''}`}
            onClick={onSaveWord}
            aria-pressed={savedWord}
            aria-label={
              savedWord
                ? L(`已在语块本：${lookup.word}`, `In your phrasebook: ${lookup.word}`)
                : L(`收藏到语块本：${lookup.word}`, `Save to phrasebook: ${lookup.word}`)
            }
          >
            {savedWord ? (
              <BookmarkCheck size={14} aria-hidden="true" />
            ) : (
              <BookmarkPlus size={14} aria-hidden="true" />
            )}
            {savedWord ? L('已在语块本', 'Saved') : L('收藏到语块本', 'Save phrase')}
          </button>
        </div>
      </div>

      <div className="player-lookup__section player-lookup__section--context">
        <div className="player-lookup__sec-head">
          <span className="player-lookup__sec-title">
            {L('在这句话里', 'In this line')}
          </span>
          <span className="player-lookup__line-no">
            {L(`第 ${lookup.segmentIndex + 1} 句`, `Line ${lookup.segmentIndex + 1}`)}
          </span>
        </div>
        <blockquote className="player-lookup__quote" lang={targetLang} title={source.text}>
          “{source.text}”
        </blockquote>
        {local.contextual ? (
          <p className="player-lookup__meaning" lang={uiLang}>
            {contextual}
          </p>
        ) : localSenses.length ? (
          <>
            <p className="player-lookup__meaning" lang={uiLang}>
              {localized(localSenses[0].definition, locale)}
            </p>
            <p className="player-lookup__note">
              <Info size={12} aria-hidden="true" />
              <span>
                {L(
                  '这是词典里的通用释义；这句话里还没有收录更具体的语境义。',
                  'A general dictionary sense — this line doesn’t have a more specific gloss yet.',
                )}
              </span>
            </p>
          </>
        ) : (
          <p className="player-lookup__note">
            <Info size={12} aria-hidden="true" />
            <span>
              {L(
                '本地词库还没收录这个词的语境义。看看下面的在线释义，或让 AI 结合整句解释。',
                'No contextual gloss for this word yet. Try the online dictionary below, or ask AI to explain it in the line.',
              )}
            </span>
          </p>
        )}
      </div>

      <div className="player-lookup__section">
        <div className="player-lookup__sec-head">
          <span className="player-lookup__sec-title">{L('常用释义', 'Dictionary')}</span>
          <span className="player-lookup__sec-meta">
            {local.local.length
              ? L(`${local.local.length} 条词条`, `${local.local.length} ${local.local.length === 1 ? 'entry' : 'entries'}`)
              : ''}
          </span>
        </div>
        {localSenses.length ? (
          <ul className="player-lookup__senses">
            {localSenses.map((sense, index) => (
              <li key={index}>
                <div className="player-lookup__sense-head">
                  <span className="player-lookup__pos">{sense.pos}</span>
                </div>
                <p lang={uiLang}>{localized(sense.definition, locale)}</p>
                {sense.example ? (
                  <p className="player-lookup__example" lang={targetLang}>
                    {sense.example}
                    {sense.exampleTranslation ? (
                      <span lang={uiLang}> — {localized(sense.exampleTranslation, locale)}</span>
                    ) : null}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p className="player-lookup__note">
            <Info size={12} aria-hidden="true" />
            <span>
              {L(
                '本地词库还没有收录这个词。',
                'This word isn’t in the local lexicon yet.',
              )}
            </span>
          </p>
        )}
      </div>

      {!isChinese ? (
        <div className="player-lookup__section player-lookup__section--online">
          <div className="player-lookup__sec-head">
            <span className="player-lookup__sec-title">{L('在线词典', 'Online')}</span>
            {result?.external ? (
              <span className="player-lookup__sec-meta">{externalSource}</span>
            ) : lookup.loading ? (
              <span className="player-lookup__sec-meta">
                <LoaderCircle className="player-spin" size={12} aria-hidden="true" />
                {L('查询中', 'Looking up')}
              </span>
            ) : null}
          </div>
          {lookup.loading ? (
            <div className="player-lookup__loading">
              <span className="spinner" aria-hidden="true" />
              <span>{L('正在查询在线释义…', 'Searching the online dictionaries…')}</span>
            </div>
          ) : lookup.error ? (
            <p className="player-lookup__note player-lookup__note--warn">
              <AlertCircle size={12} aria-hidden="true" />
              <span>{lookup.error}</span>
            </p>
          ) : externalEntries.length ? (
            <>
              <ul className="player-lookup__senses player-lookup__senses--ext">
                {externalEntries.map((entry, index) => (
                  <li key={index}>
                    <div className="player-lookup__sense-head">
                      <span className="player-lookup__pos">{entry.partOfSpeech || '—'}</span>
                    </div>
                    <p>{entry.definition}</p>
                    {entry.example ? <p className="player-lookup__example">“{entry.example}”</p> : null}
                  </li>
                ))}
              </ul>
              <p className="player-lookup__source">
                {L(
                  `释义来自 ${externalSource}${externalCount > 4 ? `（共 ${externalCount} 条，显示前 4 条）` : ''}，通常为英文。`,
                  `Definitions from ${externalSource}${externalCount > 4 ? ` (${externalCount} in total, showing the first 4)` : ''}; usually in English.`,
                )}
              </p>
            </>
          ) : (
            <p className="player-lookup__note">
              <Info size={12} aria-hidden="true" />
              <span>
                {result?.externalError
                  ? result.externalError
                  : L('在线词典没有找到更多释义。', 'The online dictionaries had nothing more to add.')}
              </span>
            </p>
          )}
        </div>
      ) : (
        <p className="player-lookup__note player-lookup__note--quiet">
          <Info size={12} aria-hidden="true" />
          <span>
            {L(
              '中文词语使用本地词库与语境释义，不查询外部词典。',
              'Chinese tokens use the local lexicon and in-line glosses — no external dictionary lookup.',
            )}
          </span>
        </p>
      )}

      <div className="player-lookup__ai">
        {hasAi ? (
          ai.loading ? (
            <div className="player-ai__loading">
              <span className="spinner" aria-hidden="true" />
              <span>{L('AI 正在读这句话…', 'AI is reading the line…')}</span>
              <button type="button" className="player-ai__cancel" onClick={onCancelExplain}>
                <Square size={11} aria-hidden="true" />
                {L('停止', 'Stop')}
              </button>
            </div>
          ) : (
            <button type="button" className="player-ai__btn" onClick={onExplain}>
              <Sparkles size={15} aria-hidden="true" />
              {ai.text || ai.error
                ? L('再让 AI 解释一次', 'Ask AI again')
                : L('让 AI 解释这个语境', 'Ask AI what it means here')}
            </button>
          )
        ) : (
          <p className="player-ai__hint">
            <Sparkles size={14} aria-hidden="true" />
            <span>
              {L(
                '配置一个 AI 模型，就能问它这个词在这句话里为什么这样用。',
                'Add an AI model to ask why this word works this way in this line.',
              )}
            </span>
            <Link to="/settings" className="link">
              {L('去设置', 'Open settings')} →
            </Link>
          </p>
        )}
        {ai.error ? (
          <p className="player-ai__error" role="alert">
            <AlertCircle size={13} aria-hidden="true" />
            <span>{ai.error}</span>
          </p>
        ) : null}
        {ai.text ? (
          <div className="player-ai__answer">
            <span className="player-ai__label">
              <Sparkles size={12} aria-hidden="true" />
              {L('AI 语境解释', 'AI · in context')}
            </span>
            <p lang={uiLang}>{ai.text}</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
