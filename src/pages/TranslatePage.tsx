import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeftRight,
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  History,
  Languages,
  Plus,
  Settings,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { EmptyState, Spinner } from '../components/ui';
import { useAppStore, hasAiConfig, getActiveConnection } from '../store';
import { allLexicon, PHRASEBOOK } from '../data/content';
import { LANGUAGES, getAccent, getLanguage } from '../data/languages';
import type { LanguageCode, LexiconEntry, PhraseEntry } from '../types';
import { friendlyAiError, translateText, type TranslationResult } from '../lib/ai';
import { speakText, stopSpeaking } from '../lib/audio';
import { useUiCopy } from '../lib/ui';
import './translate.css';

type SourceLang = 'auto' | LanguageCode;
type OfflineResult = { phrase: PhraseEntry; translation: string };
type HistoryItem = {
  id: string;
  text: string;
  source: SourceLang;
  target: LanguageCode;
  translation: string;
  at: number;
};

const HISTORY_KEY = 'lingoloom-translate-history-v1';

function normalize(value: string): string {
  return value.toLowerCase().replace(/[’']/g, "'").replace(/[\s.,!?;:，。！？；：…]+/g, ' ').trim();
}

function targetNameFor(code: LanguageCode): string {
  if (code === 'zh') return 'Simplified Chinese';
  if (code === 'en') return 'English';
  return getLanguage(code).name.en;
}

function loadHistory(): HistoryItem[] {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as HistoryItem[];
    return Array.isArray(parsed) ? parsed.slice(0, 6) : [];
  } catch {
    return [];
  }
}

export default function TranslatePage() {
  const { locale, L } = useUiCopy();
  const profile = useAppStore((state) => state.profile);
  const settings = useAppStore((state) => state.settings);
  const customContent = useAppStore((state) => state.customContent);
  const addChunk = useAppStore((state) => state.addChunk);
  const pushToast = useAppStore((state) => state.pushToast);
  const aiReady = hasAiConfig({ settings });
  const activeConnection = getActiveConnection({ settings });

  const initialPhrase = useMemo(() => {
    if (locale === 'zh') {
      return PHRASEBOOK.find((entry) => entry.id === 'en-bill-please') ?? PHRASEBOOK.find((entry) => entry.language === 'en') ?? PHRASEBOOK[0];
    }
    return PHRASEBOOK.find((entry) => entry.id === 'zh-how-much') ?? PHRASEBOOK.find((entry) => entry.language === 'zh') ?? PHRASEBOOK[0];
  }, [locale]);

  const [text, setText] = useState(initialPhrase?.text ?? '');
  const [source, setSource] = useState<SourceLang>('auto');
  const [target, setTarget] = useState<LanguageCode>(locale === 'zh' ? 'zh' : 'en');
  const [result, setResult] = useState<TranslationResult | null>(null);
  const [offline, setOffline] = useState<OfflineResult | null>(null);
  const [lexicon, setLexicon] = useState<LexiconEntry[]>([]);
  const [emptyNote, setEmptyNote] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [translatedText, setTranslatedText] = useState('');
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [copied, setCopied] = useState('');
  const [speaking, setSpeaking] = useState(false);
  const [saved, setSaved] = useState<Set<string>>(new Set());

  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const targetAccent = getAccent(target, target === profile.learningLanguage ? profile.accentId : undefined);
  const sourceLabel = source === 'auto' ? L('自动检测', 'Auto-detect') : getLanguage(source).name[locale];
  const targetLabel = getLanguage(target).name[locale];
  const canSwap = source !== 'auto';
  const charCount = text.length;

  useEffect(() => {
    mountedRef.current = true;
    setHistory(loadHistory());
    if (initialPhrase) {
      runOffline(initialPhrase.text, 'auto', target, false);
    }
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      stopSpeaking();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearOutput = () => {
    setResult(null);
    setOffline(null);
    setLexicon([]);
    setEmptyNote(false);
    setError('');
    setTranslatedText('');
  };

  function runOffline(value: string, src: SourceLang, tgt: LanguageCode, record = false): boolean {
    const normalized = normalize(value);
    const targetTextOf = (phrase: PhraseEntry): string | null => {
      if (tgt === 'zh') return phrase.translations.zh;
      if (tgt === 'en') return phrase.translations.en;
      return null;
    };
    let match: PhraseEntry | undefined;
    if (normalized) {
      match = PHRASEBOOK.find(
        (phrase) => (src === 'auto' || phrase.language === src) && normalize(phrase.text) === normalized,
      );
      if (!match && src !== 'auto') {
        const fixedSource = src as LanguageCode;
        match = PHRASEBOOK.find(
          (phrase) =>
            phrase.language === tgt &&
            normalize((fixedSource === 'zh' || fixedSource === 'en' ? phrase.translations[fixedSource] : '') ?? '') === normalized,
        );
      }
    }
    setResult(null);
    setLexicon([]);
    setEmptyNote(false);
    setError('');
    setTranslatedText(value);
    if (match) {
      const translated = targetTextOf(match);
      if (translated) {
        setOffline({ phrase: match, translation: translated });
        if (record) recordHistory(value, src, tgt, translated);
        return true;
      }
    }
    setOffline(null);
    if (normalized) {
      const entries = allLexicon(customContent).filter(
        (entry) => (src === 'auto' || entry.language === src) && normalize(entry.word) === normalized,
      );
      if (entries.length) {
        setLexicon(entries);
        return true;
      }
    }
    setEmptyNote(true);
    return false;
  }

  const recordHistory = (value: string, src: SourceLang, tgt: LanguageCode, translation: string) => {
    const item: HistoryItem = {
      id: `tr-${Date.now().toString(36)}`,
      text: value,
      source: src,
      target: tgt,
      translation,
      at: Date.now(),
    };
    setHistory((previous) => {
      const next = [item, ...previous.filter((entry) => !(normalize(entry.text) === normalize(value) && entry.target === tgt))].slice(0, 6);
      try {
        localStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      } catch {
        // storage may be full or blocked; history is a convenience only
      }
      return next;
    });
  };

  const runTranslate = async (override?: { text?: string; source?: SourceLang; target?: LanguageCode }) => {
    const value = (override?.text ?? text).trim();
    const src = override?.source ?? source;
    const tgt = override?.target ?? target;
    if (!value) {
      setError(L('先写一句想翻译的话。', 'Write something to translate first.'));
      return;
    }
    if (src !== 'auto' && src === tgt) {
      setError(L('原文和译文是同一种语言，换一个目标语言试试。', 'Source and target are the same language — pick another target.'));
      return;
    }
    setError('');
    setResult(null);
    setOffline(null);
    setLexicon([]);
    setEmptyNote(false);
    setTranslatedText(value);

    if (!aiReady) {
      runOffline(value, src, tgt, true);
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const response = await translateText({
        settings,
        text: value,
        sourceName: src === 'auto' ? 'the auto-detected source language' : getLanguage(src).name.en,
        targetName: targetNameFor(tgt),
        uiLocale: locale,
        signal: controller.signal,
      });
      if (!mountedRef.current) return;
      setResult(response);
      recordHistory(value, src, tgt, response.translation);
    } catch (err) {
      if (!mountedRef.current) return;
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if ((err as { code?: string })?.code === 'ABORT') return;
      setError(friendlyAiError(err, locale));
    } finally {
      if (mountedRef.current) setLoading(false);
      abortRef.current = null;
    }
  };

  const handleTextChange = (value: string) => {
    setText(value);
    if (loading) {
      abortRef.current?.abort();
      setLoading(false);
    }
    clearOutput();
  };

  const swapLanguages = () => {
    if (!canSwap) return;
    const nextSource = target;
    const nextTarget = source;
    setSource(nextSource);
    setTarget(nextTarget);
    setResult(null);
    setOffline(null);
    setLexicon([]);
    setEmptyNote(false);
    setError('');
    if (!aiReady && text.trim()) {
      runOffline(text, nextSource, nextTarget, false);
    } else {
      clearOutput();
    }
  };

  const applyExample = (phrase: PhraseEntry) => {
    let tgt: LanguageCode = target;
    if (phrase.language === tgt) tgt = locale === 'zh' ? 'zh' : 'en';
    if (phrase.language === tgt) tgt = 'zh';
    setText(phrase.text);
    setSource('auto');
    setTarget(tgt);
    setError('');
    runOffline(phrase.text, 'auto', tgt, false);
    textareaRef.current?.focus();
  };

  const clearAll = () => {
    abortRef.current?.abort();
    setLoading(false);
    setText('');
    setSource('auto');
    clearOutput();
    setSaved(new Set());
    textareaRef.current?.focus();
  };

  const copy = async (value: string, key: string) => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const area = document.createElement('textarea');
        area.value = value;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        document.execCommand('copy');
        area.remove();
      }
      setCopied(key);
      window.setTimeout(() => setCopied((current) => (current === key ? '' : current)), 1800);
      pushToast(L('已复制到剪贴板。', 'Copied to clipboard.'));
    } catch {
      pushToast(L('复制失败，请手动选择文本。', 'Couldn’t copy — select the text manually.'), 'error');
    }
  };

  const speak = async (value: string) => {
    stopSpeaking();
    setSpeaking(true);
    try {
      await speakText(value, { accent: targetAccent, settings });
    } finally {
      if (mountedRef.current) setSpeaking(false);
    }
  };

  const saveAiChunk = (chunk: { text: string; meaning: string; example?: string }) => {
    const key = `${chunk.text}::${target}`;
    if (saved.has(key)) return;
    addChunk({
      text: chunk.text,
      meaning: chunk.meaning,
      meaningEn: locale === 'en' ? chunk.meaning : undefined,
      example: chunk.example,
      language: target,
      source: 'Translate desk',
      sourceId: `tr-${Date.now().toString(36)}`,
      tags: ['translation'],
    });
    setSaved((prev) => new Set(prev).add(key));
    pushToast(L('语块已收藏。', 'Chunk saved to your notebook.'));
  };

  const saveOfflineChunk = () => {
    if (!offline) return;
    const key = `offline-${offline.phrase.id}::${target}`;
    if (saved.has(key)) return;
    const learning = profile.learningLanguage;
    const chunkIsLearning = offline.phrase.language === learning || target === learning;
    const chunkText = offline.phrase.language === learning ? offline.phrase.text : offline.translation;
    const chunkMeaning = offline.phrase.language === learning ? offline.translation : offline.phrase.text;
    addChunk({
      text: chunkText,
      meaning: chunkMeaning,
      meaningEn: locale === 'en' ? chunkMeaning : undefined,
      example: offline.phrase.context?.[locale],
      language: chunkIsLearning ? learning : target,
      source: 'Translate desk',
      sourceId: offline.phrase.id,
      tags: offline.phrase.tags,
    });
    setSaved((prev) => new Set(prev).add(key));
    pushToast(L('语块已收藏。', 'Chunk saved to your notebook.'));
  };

  const restoreHistory = (item: HistoryItem) => {
    setText(item.text);
    setSource(item.source);
    setTarget(item.target);
    setSaved(new Set());
    setError('');
    if (aiReady) {
      setResult(null);
      setOffline(null);
      setLexicon([]);
      setEmptyNote(false);
      void runTranslate({ text: item.text, source: item.source, target: item.target });
    } else {
      runOffline(item.text, item.source, item.target, false);
    }
    textareaRef.current?.focus();
  };

  const clearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(HISTORY_KEY);
    } catch {
      // ignore
    }
  };

  const examples = useMemo(
    () =>
      PHRASEBOOK.filter((entry) =>
        locale === 'zh' ? entry.language === 'en' : entry.language === 'zh',
      ).slice(0, 3),
    [locale],
  );

  const stale = Boolean((result || offline || lexicon.length || emptyNote) && translatedText && translatedText !== text.trim());
  const hasOutput = Boolean(result || offline || lexicon.length || emptyNote || loading || error);
  const statusLabel = aiReady ? `${activeConnection.provider.name} · ${activeConnection.model}` : L('离线短语库', 'Offline phrasebook');

  return (
    <div className="tr-page">
      <header className="tr-head">
        <div className="tr-head__copy">
          <div className="eyebrow">
            <Sparkles size={13} /> {L('THE TRANSLATION DESK · 翻译台', 'THE TRANSLATION DESK')}
          </div>
          <h1>
            {L('不只翻对，', 'Don’t just translate it.')}
            <br />
            <em className="serif-italic">{L('还要说得像你。', 'Say it like you mean it.')}</em>
          </h1>
          <p>
            {L(
              '一句自然的译文，顺带告诉你为什么这样说、还能怎么说。把好用的表达直接收进语块本。',
              'A natural translation, plus why it works and other ways to say it. Save the good bits straight to your notebook.',
            )}
          </p>
          <div className="tr-head__status">
            <span className={`tr-status-dot ${aiReady ? 'tr-status-dot--on' : ''}`} />
            {aiReady ? L('AI 深度翻译已接入', 'AI translation connected') : L('离线短语库模式', 'Offline phrasebook mode')} · {statusLabel}
            <Link to="/settings" className="tr-inline-link">
              {aiReady ? L('切换模型', 'Change model') : L('接入 AI 翻译任意句子', 'Connect AI for any sentence')} <ArrowRight size={12} />
            </Link>
          </div>
        </div>
        <div className="tr-head__quote" aria-hidden="true">
          <span>“</span>
          <p>
            {L(
              '翻译不是换词，是换一身衣服；合身，比逐字对应更重要。',
              'Translation is not swapping words. It’s changing clothes — fit matters more than word-for-word.',
            )}
          </p>
          <small>LingoLoom field note</small>
        </div>
      </header>

      <section className="tr-workspace card" aria-label={L('翻译工作台', 'Translation workspace')}>
        <div className="tr-langbar">
          <div className="tr-langbar__side">
            <span className="eyebrow">{L('从', 'FROM')}</span>
            <select
              className="select tr-lang-select"
              value={source}
              aria-label={L('源语言', 'Source language')}
              onChange={(event) => {
                const next = event.target.value as SourceLang;
                setSource(next);
                clearOutput();
              }}
            >
              <option value="auto">{L('自动检测', 'Auto-detect')}</option>
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>{language.name[locale]} · {language.nativeName}</option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="tr-swap"
            onClick={swapLanguages}
            disabled={!canSwap}
            aria-label={L('交换源语言与目标语言', 'Swap source and target languages')}
            title={canSwap ? L('交换语言', 'Swap languages') : L('自动检测时无法交换', 'Choose a source language to swap')}
          >
            <ArrowLeftRight size={17} />
          </button>
          <div className="tr-langbar__side">
            <span className="eyebrow">{L('到', 'TO')}</span>
            <select
              className="select tr-lang-select"
              value={target}
              aria-label={L('目标语言', 'Target language')}
              onChange={(event) => {
                const next = event.target.value as LanguageCode;
                setTarget(next);
                clearOutput();
              }}
            >
              {LANGUAGES.map((language) => (
                <option key={language.code} value={language.code}>{language.name[locale]} · {language.nativeName}</option>
              ))}
            </select>
          </div>
          <div className="tr-langbar__hint">
            {aiReady ? (
              <>
                <Sparkles size={12} /> {L('AI 会给出更自然的说法、语感笔记与可收藏语块', 'AI adds natural alternatives, nuance notes and chunks to steal')}
              </>
            ) : (
              <>
                <BookOpen size={12} /> {L('无需 Key：先查离线短语库与本地词典', 'No key needed: offline phrasebook + local dictionary')}
              </>
            )}
          </div>
        </div>

        <div className="tr-panes">
          <div className="tr-pane tr-pane--input">
            <div className="tr-pane__head">
              <label htmlFor="tr-input" className="tr-pane__label">
                {L('原文', 'Source text')} <span>{sourceLabel}</span>
              </label>
              <span className={`tr-count ${charCount > 1000 ? 'tr-count--over' : ''}`}>{charCount} / 1000</span>
            </div>
            <textarea
              id="tr-input"
              ref={textareaRef}
              className="tr-textarea"
              value={text}
              maxLength={1000}
              rows={5}
              placeholder={L('写下想翻译的句子，或从下面选一个例子…', 'Write a sentence to translate, or pick an example below…')}
              onChange={(event) => handleTextChange(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
                  event.preventDefault();
                  void runTranslate();
                }
              }}
            />
            <div className="tr-examples">
              <span className="tr-examples__label">{L('试试这些', 'Try one')}</span>
              {examples.map((phrase) => (
                <button key={phrase.id} type="button" className="tr-example" onClick={() => applyExample(phrase)}>
                  {phrase.text}
                </button>
              ))}
            </div>
            <div className="tr-input-foot">
              <div className="tr-input-foot__left">
                <button type="button" className="tr-text-btn" onClick={clearAll} disabled={!text && !hasOutput}>
                  <Trash2 size={13} /> {L('清空', 'Clear')}
                </button>
                <span className="tr-shortcut">⌘ / Ctrl + Enter</span>
              </div>
              <button
                type="button"
                className="btn btn--primary tr-translate-btn"
                onClick={() => void runTranslate()}
                disabled={loading || !text.trim()}
              >
                {loading ? <Spinner /> : aiReady ? <Sparkles size={15} /> : <BookOpen size={15} />}
                {loading ? L('正在翻…', 'Translating…') : aiReady ? L('翻译 · 顺便学会', 'Translate & learn') : L('查离线短语库', 'Look up offline')}
                {!loading ? <ArrowRight size={15} className="btn__arrow" /> : null}
              </button>
            </div>
          </div>

          <div className="tr-pane tr-pane--output" aria-live="polite">
            <div className="tr-pane__head">
              <span className="tr-pane__label">
                {L('译文', 'Translation')} <span>{targetLabel}</span>
              </span>
              <span className={`badge ${aiReady ? 'badge--green' : 'badge--gold'}`}>
                {aiReady ? <Sparkles size={11} /> : <BookOpen size={11} />}
                {aiReady ? 'AI' : L('离线', 'Offline')}
              </span>
            </div>

            {loading ? (
              <div className="tr-loading">
                <div className="tr-skeleton tr-skeleton--lg" />
                <div className="tr-skeleton" />
                <div className="tr-skeleton tr-skeleton--short" />
                <div className="tr-loading__foot"><Spinner /> {L('正在找一个更自然的说法…', 'Looking for the most natural way to say it…')}</div>
              </div>
            ) : error ? (
              <div className="tr-error" role="alert">
                <AlertCircle size={20} />
                <div>
                  <strong>{L('这次没翻成。', 'That didn’t come through.')}</strong>
                  <p>{error}</p>
                  <div className="tr-error__actions">
                    <button type="button" className="btn btn--secondary btn--sm" onClick={() => void runTranslate()}>
                      <ArrowLeftRight size={13} /> {L('再试一次', 'Try again')}
                    </button>
                    <Link to="/settings" className="btn btn--ghost btn--sm"><Settings size={13} /> {L('检查 AI 设置', 'Check AI settings')}</Link>
                  </div>
                </div>
              </div>
            ) : result ? (
              <div className={`tr-result ${stale ? 'tr-result--stale' : ''}`}>
                <div className="tr-result__main">
                  <p className="tr-result__translation">{result.translation}</p>
                  <div className="tr-result__tools">
                    <button type="button" className="tr-tool" onClick={() => void copy(result.translation, 'main')}>
                      {copied === 'main' ? <Check size={14} /> : <Copy size={14} />} {copied === 'main' ? L('已复制', 'Copied') : L('复制', 'Copy')}
                    </button>
                    <button type="button" className="tr-tool" onClick={() => void speak(result.translation)} disabled={speaking}>
                      {speaking ? <Spinner /> : <Volume2 size={14} />} {L('朗读', 'Listen')}
                    </button>
                  </div>
                </div>
                {result.alternatives.length ? (
                  <div className="tr-alts">
                    <div className="tr-subhead"><span>{L('换一种说法', 'Other ways to say it')}</span></div>
                    {result.alternatives.map((alt, index) => (
                      <div key={`${alt.text}-${index}`} className="tr-alt">
                        <div className="tr-alt__top">
                          <span className="tr-alt__label">{alt.label || L('另一种说法', 'Alternative')}</span>
                          <button type="button" className="tr-mini-copy" onClick={() => void copy(alt.text, `alt-${index}`)} aria-label={L('复制', 'Copy')}>
                            {copied === `alt-${index}` ? <Check size={13} /> : <Copy size={13} />}
                          </button>
                        </div>
                        <p>{alt.text}</p>
                        {alt.note ? <small>{alt.note}</small> : null}
                      </div>
                    ))}
                  </div>
                ) : null}
                {result.notes.length ? (
                  <div className="tr-notes">
                    <div className="tr-subhead"><span>{L('语感笔记', 'Nuance notes')}</span></div>
                    <ul>
                      {result.notes.map((note, index) => (
                        <li key={index}><Sparkles size={12} /><span>{note}</span></li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {result.chunks.length ? (
                  <div className="tr-chunks">
                    <div className="tr-subhead"><span>{L('顺手偷走的语块', 'Chunks to steal')}</span></div>
                    {result.chunks.map((chunk, index) => {
                      const key = `${chunk.text}::${target}`;
                      const isSaved = saved.has(key);
                      return (
                        <div key={`${chunk.text}-${index}`} className="tr-chunk">
                          <div className="tr-chunk__copy">
                            <strong>{chunk.text}</strong>
                            <span>{chunk.meaning}</span>
                            {chunk.example ? <small>{chunk.example}</small> : null}
                          </div>
                          <button
                            type="button"
                            className={`btn btn--sm ${isSaved ? 'btn--soft' : 'btn--secondary'}`}
                            onClick={() => saveAiChunk(chunk)}
                            disabled={isSaved}
                          >
                            {isSaved ? <Check size={13} /> : <Plus size={13} />} {isSaved ? L('已收藏', 'Saved') : L('收藏', 'Save')}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                ) : null}
                {stale ? (
                  <button type="button" className="tr-stale-btn" onClick={() => void runTranslate()}>
                    {L('原文已改动，重新翻译', 'Source changed — translate again')} <ArrowRight size={12} />
                  </button>
                ) : null}
              </div>
            ) : offline ? (
              <div className={`tr-result ${stale ? 'tr-result--stale' : ''}`}>
                <div className="tr-result__main">
                  <div className="tr-result__eyebrow">
                    <BookOpen size={12} /> {L('离线短语库命中', 'Found in the offline phrasebook')}
                  </div>
                  <p className="tr-result__translation">{offline.translation}</p>
                  <div className="tr-result__tools">
                    <button type="button" className="tr-tool" onClick={() => void copy(offline.translation, 'main')}>
                      {copied === 'main' ? <Check size={14} /> : <Copy size={14} />} {copied === 'main' ? L('已复制', 'Copied') : L('复制', 'Copy')}
                    </button>
                    <button type="button" className="tr-tool" onClick={() => void speak(offline.translation)} disabled={speaking}>
                      {speaking ? <Spinner /> : <Volume2 size={14} />} {L('朗读', 'Listen')}
                    </button>
                  </div>
                </div>
                <div className="tr-offline-source">
                  <span className="eyebrow">{L('原文', 'SOURCE')}</span>
                  <p>{offline.phrase.text}</p>
                  {offline.phrase.context ? <small>{offline.phrase.context[locale]}</small> : null}
                </div>
                <div className="tr-offline-cta">
                  <button type="button" className={`btn btn--sm ${saved.has(`offline-${offline.phrase.id}::${target}`) ? 'btn--soft' : 'btn--primary'}`} onClick={saveOfflineChunk} disabled={saved.has(`offline-${offline.phrase.id}::${target}`)}>
                    {saved.has(`offline-${offline.phrase.id}::${target}`) ? <Check size={13} /> : <Plus size={13} />}
                    {saved.has(`offline-${offline.phrase.id}::${target}`) ? L('已收藏', 'Saved') : L('收藏这个表达', 'Save this phrase')}
                  </button>
                  {!aiReady ? (
                    <Link to="/settings" className="btn btn--secondary btn--sm">
                      <Sparkles size={13} /> {L('接入 AI，翻译任意句子', 'Connect AI for any sentence')}
                    </Link>
                  ) : null}
                </div>
                <p className="tr-offline-note">
                  {L('当前未接入 AI，只匹配离线短语库与本地词典。接入任意模型后，可以翻译任意句子并获得语感笔记。', 'No AI connected: this matches the offline phrasebook and local dictionary. Connect any model to translate anything and get nuance notes.')}
                </p>
                {stale ? (
                  <button type="button" className="tr-stale-btn" onClick={() => void runTranslate()}>
                    {L('原文已改动，重新查询', 'Source changed — look up again')} <ArrowRight size={12} />
                  </button>
                ) : null}
              </div>
            ) : lexicon.length ? (
              <div className="tr-lexicon">
                <div className="tr-result__eyebrow"><BookOpen size={12} /> {L('本地词典释义', 'Local dictionary')}</div>
                {lexicon.map((entry) => (
                  <div key={`${entry.language}-${entry.word}`} className="tr-lex-entry">
                    <div className="tr-lex-entry__head">
                      <strong>{entry.word}</strong>
                      {entry.phonetic ? <span>{entry.phonetic}</span> : null}
                      {entry.cefr ? <span className="badge badge--neutral">{entry.cefr}</span> : null}
                    </div>
                    {entry.senses.map((sense, index) => (
                      <div key={index} className="tr-lex-sense">
                        <span className="tr-lex-pos">{sense.pos}</span>
                        <p>{sense.definition[locale]}</p>
                        {sense.example ? <small>{sense.example}</small> : null}
                      </div>
                    ))}
                  </div>
                ))}
                {!aiReady ? (
                  <p className="tr-offline-note">
                    {L('这是单词的本地释义。要翻译整句并得到地道表达，请接入 AI。', 'These are local word senses. Connect an AI to translate whole sentences and get natural alternatives.')}
                  </p>
                ) : null}
                <Link to="/settings" className="btn btn--secondary btn--sm"><Sparkles size={13} /> {L('用 AI 深度翻译整句', 'Translate the whole sentence with AI')}</Link>
              </div>
            ) : emptyNote ? (
              <div className="tr-empty">
                <EmptyState
                  icon={<Languages size={22} />}
                  title={L('离线短语库暂时没有这一句。', 'Not in the offline phrasebook yet.')}
                  description={
                    aiReady
                      ? L('点一下“翻译”，AI 会给你一个自然的版本。', 'Hit “Translate” and the AI will find a natural version.')
                      : L('离线短语库只收录了 31 个高频场景表达；接入任意 AI 模型后，可以翻译任意句子。', 'The offline phrasebook holds 31 high-frequency phrases. Connect any AI model to translate anything.')
                  }
                  action={
                    !aiReady ? (
                      <Link to="/settings" className="btn btn--primary btn--sm">
                        <Sparkles size={14} /> {L('接入 AI 模型', 'Connect an AI model')}
                      </Link>
                    ) : (
                      <button type="button" className="btn btn--primary btn--sm" onClick={() => void runTranslate()}>
                        <Sparkles size={14} /> {L('用 AI 翻译', 'Translate with AI')}
                      </button>
                    )
                  }
                />
              </div>
            ) : (
              <div className="tr-idle">
                <div className="tr-idle__mark"><Languages size={26} /></div>
                <h3>{L('译文会出现在这里。', 'Your translation will land here.')}</h3>
                <p>
                  {aiReady
                    ? L('写下句子，点“翻译”。除了译文，你还会得到 2 个更自然/更正式的说法、语感笔记和可收藏的语块。', 'Write a sentence and hit Translate. You’ll get the translation plus two more ways to say it, nuance notes and chunks to keep.')
                    : L('现在可以先查 31 个离线高频表达与 55 个本地词典词条。接入 AI 后，任意句子都能翻。', 'Right now you can look up 31 offline phrases and 55 local dictionary entries. Connect an AI to translate anything.')}
                </p>
                <div className="tr-idle__examples">
                  {examples.map((phrase) => (
                    <button key={phrase.id} type="button" className="tr-example" onClick={() => applyExample(phrase)}>
                      {phrase.text} <ArrowRight size={11} />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      <div className="tr-below">
        <section className="tr-history card">
          <div className="tr-below__head">
            <div>
              <div className="eyebrow"><History size={12} /> {L('最近翻译', 'RECENTLY TRANSLATED')}</div>
              <h3>{L('翻过的句子，随时回来看看。', 'A little shelf of past translations.')}</h3>
            </div>
            {history.length ? (
              <button type="button" className="tr-text-btn" onClick={clearHistory}>
                <Trash2 size={12} /> {L('清空', 'Clear')}
              </button>
            ) : null}
          </div>
          {history.length ? (
            <div className="tr-history__list">
              {history.map((item) => (
                <button key={item.id} type="button" className="tr-history__item" onClick={() => restoreHistory(item)}>
                  <span className="tr-history__langs">
                    {item.source === 'auto' ? L('自动', 'Auto') : getLanguage(item.source).badge} <ArrowRight size={10} /> {getLanguage(item.target).badge}
                  </span>
                  <span className="tr-history__text">{item.text}</span>
                  <span className="tr-history__translation">{item.translation}</span>
                </button>
              ))}
            </div>
          ) : (
            <p className="tr-below__empty">
              {L('翻译过的句子会留在这里，方便你回头再听一遍、再读一遍。', 'Translations you make will rest here so you can revisit and re-listen.')}
            </p>
          )}
        </section>

        <section className="tr-phrasebook card">
          <div className="tr-below__head">
            <div>
              <div className="eyebrow"><BookOpen size={12} /> {L('离线短语本', 'OFFLINE PHRASEBOOK')}</div>
              <h3>{L('31 句日常救场，断网也能用。', '31 everyday rescues — even offline.')}</h3>
            </div>
            <Link to="/offline" className="tr-below__link">
              {L('离线包', 'Offline packs')} <ArrowRight size={12} />
            </Link>
          </div>
          <div className="tr-phrase-list">
            {examples.map((phrase) => (
              <button key={phrase.id} type="button" className="tr-phrase" onClick={() => applyExample(phrase)}>
                <span className="tr-phrase__text">{phrase.text}</span>
                <span className="tr-phrase__trans">{locale === 'zh' ? phrase.translations.zh : phrase.translations.en}</span>
                <ArrowRight size={13} />
              </button>
            ))}
          </div>
        </section>
      </div>

      <p className="tr-footnote">
        {L('翻译来自你选择的 AI 模型；离线短语与词典来自 LingoLoom 内置语料。你的输入不会经过 LingoLoom 服务器。', 'Translations come from your chosen AI model; offline phrases and dictionary entries are built into LingoLoom. Your input never passes through a LingoLoom server.')}
      </p>
    </div>
  );
}
