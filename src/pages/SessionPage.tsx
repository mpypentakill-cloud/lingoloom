import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Circle,
  Clock,
  Languages,
  ListChecks,
  Mic,
  RotateCcw,
  Send,
  Settings,
  Sparkles,
  Square,
  Target,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { Avatar, Modal, ProgressRing, Spinner, Waveform } from '../components/ui';
import { useAppStore, hasAiConfig } from '../store';
import { allScenarios, defaultTasksForLanguage, freeTalkScenario } from '../data/content';
import { EMOTION_MAP, EMOTIONS, ERROR_CATEGORY_MAP } from '../data/catalog';
import { getAccent, getLanguage } from '../data/languages';
import {
  AiError,
  analyzeLearnerTurn,
  friendlyAiError,
  generateSessionInsight,
  roleplaySystemFor,
  streamChat,
  translateText,
} from '../lib/ai';
import type {
  ChatMessage,
  ChunkSeed,
  Correction,
  EmotionId,
  LanguageDef,
  LocalizedText,
  Scenario,
  ScenarioTask,
  SessionRecord,
} from '../types';
import { translationFor, translationLocaleFor, useUiCopy } from '../lib/ui';
import { formatDuration } from '../lib/date';
import {
  speakText,
  speechRecognitionAvailable,
  startDictation,
  stopSpeaking,
} from '../lib/audio';

type Engine = 'ai' | 'demo' | 'none';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export default function SessionPage() {
  const scenarioId = useAppStore((state) => state.conversation.scenarioId);
  const languageCode = useAppStore((state) => state.profile.learningLanguage);
  const accentId = useAppStore((state) => state.conversation.accentId);
  const level = useAppStore((state) => state.conversation.level);
  const customContent = useAppStore((state) => state.customContent);
  const lastSession = useAppStore((state) => state.lastSession);
  const scenario = useMemo(() => {
    if (!scenarioId) return undefined;
    if (scenarioId === 'free-talk') return freeTalkScenario(languageCode, accentId, level);
    return allScenarios(customContent).find((item) => item.id === scenarioId);
  }, [scenarioId, languageCode, accentId, level, customContent]);

  // saveSession() clears the active conversation just before we navigate to the recap;
  // in that brief render, send the learner to the recap instead of the hub.
  if (!scenario) return <Navigate to={lastSession ? '/talk/recap' : '/talk'} replace />;
  return <SessionExperience scenario={scenario} />;
}

function MissionPanel({
  scenario,
  tasks,
  language,
  accentId,
  emotionId,
  taskProgress,
  engine,
  aiReady,
  demoFinished,
  analyzing,
  onEmotionChange,
  onAccentChange,
  onToggleTask,
  onSwitchToAi,
  compact = false,
}: {
  scenario: Scenario;
  tasks: ScenarioTask[];
  language: LanguageDef;
  accentId: string;
  emotionId: EmotionId;
  taskProgress: string[];
  engine: Engine;
  aiReady: boolean;
  demoFinished: boolean;
  analyzing: boolean;
  onEmotionChange: (emotion: EmotionId) => void;
  onAccentChange: (accentId: string) => void;
  onToggleTask: (taskId: string) => void;
  onSwitchToAi: () => void;
  compact?: boolean;
}) {
  const { locale, L } = useUiCopy();
  const accent = getAccent(language.code, accentId);
  const done = tasks.filter((task) => taskProgress.includes(task.id)).length;
  const percent = tasks.length ? Math.round((done / tasks.length) * 100) : 0;

  return (
    <div className={`mission-panel ${compact ? 'mission-panel--compact' : ''}`}>
      <section className="mission-card mission-persona">
        <div className="mission-persona__head">
          <Avatar name={scenario.persona.name} avatar={scenario.persona.avatar} size="lg" tone="gold" />
          <div>
            <div className="eyebrow">{L('你的对话伙伴', 'YOUR PARTNER')}</div>
            <h3>{scenario.persona.name}</h3>
            <p className="mission-persona__role">{scenario.persona.role[locale]}</p>
          </div>
        </div>
        <p className="mission-persona__bio">{scenario.persona.bio[locale]}</p>
        <div className="mission-persona__voice">
          <Waveform bars={4} />
          <span>{accent.label[locale]} · {accent.region}</span>
        </div>
        <div className="mission-field">
          <label className="field__label" htmlFor={`accent-${scenario.id}`}>{L('口音', 'Accent')}</label>
          <select
            id={`accent-${scenario.id}`}
            className="select"
            value={accentId}
            onChange={(event) => onAccentChange(event.target.value)}
          >
            {language.accents.map((item) => (
              <option key={item.id} value={item.id}>{item.label[locale]}</option>
            ))}
          </select>
        </div>
        <div className="mission-field">
          <span className="field__label">{L('此刻的情绪', 'Current mood')}</span>
          <div className="mission-moods">
            {EMOTIONS.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`mission-mood ${emotionId === item.id ? 'mission-mood--active' : ''}`}
                aria-pressed={emotionId === item.id}
                onClick={() => onEmotionChange(item.id)}
              >
                <span aria-hidden="true">{item.emoji}</span>
                {item.label[locale]}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="mission-card mission-tasks">
        <div className="mission-tasks__head">
          <div>
            <div className="eyebrow">{L('这场对话的任务', 'YOUR MISSION')}</div>
            <h3>{L('把这三件小事办成。', 'Three small things to pull off.')}</h3>
          </div>
          <ProgressRing value={percent} size={46} stroke={4} color="var(--accent)">
            <span style={{ fontSize: 11, fontWeight: 750 }}>{done}/{tasks.length}</span>
          </ProgressRing>
        </div>
        <p className="mission-tasks__mission">{scenario.mission[locale]}</p>
        <div className="mission-tasks__list">
          {tasks.map((task) => {
            const isDone = taskProgress.includes(task.id);
            return (
              <button
                key={task.id}
                type="button"
                className={`mission-task ${isDone ? 'mission-task--done' : ''}`}
                onClick={() => onToggleTask(task.id)}
                aria-pressed={isDone}
              >
                <span className="mission-task__check" aria-hidden="true">
                  {isDone ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                </span>
                <span>
                  <strong>{task.label[locale]}</strong>
                  {task.hint ? <small>{task.hint[locale]}</small> : null}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mission-tasks__hint">
          {L('AI 会在对话中自动勾选，也可以自己点一下。', 'The coach ticks these off as you go — or tap to mark one yourself.')}
        </p>
      </section>

      {engine === 'demo' ? (
        <section className="mission-card mission-demo">
          <div className="mission-demo__title">
            <Sparkles size={15} />
            {demoFinished
              ? L('离线示范已结束', 'Offline demo complete')
              : L('离线示范进行中', 'Offline demo in progress')}
          </div>
          <p>
            {demoFinished
              ? L('这场示范剧本已经走完。可以结束并复盘，也可以接入 AI 继续聊下去。', 'The scripted scene is complete. End and review it, or connect an AI and keep talking.')
              : aiReady
                ? L('你正按离线剧本体验。切换到 AI，就能自由回应。', 'You’re playing the scripted demo. Switch to AI for open-ended replies.')
                : L('没有 API Key 也能完整体验一段剧本、纠错与复盘。接入任意模型后，回复会变成即兴的。', 'No API key needed to try a full scene, corrections and recap. Connect any model and the replies become improvised.')}
          </p>
          {aiReady ? (
            <button type="button" className="btn btn--secondary btn--sm" onClick={onSwitchToAi}>
              <Sparkles size={14} /> {L('切换到 AI 继续', 'Switch to AI')}
            </button>
          ) : (
            <Link to="/settings" className="btn btn--secondary btn--sm">
              <Settings size={14} /> {L('接入 AI', 'Connect AI')}
            </Link>
          )}
        </section>
      ) : null}

      {engine === 'none' ? (
        <section className="mission-card mission-demo">
          <div className="mission-demo__title">
            <AlertCircle size={15} />
            {L('还没有接入 AI', 'No AI connected yet')}
          </div>
          <p>{L('这个场景没有离线剧本。到设置里填入任意一家模型的 API Key，就能开始对话。', 'This scene has no offline script. Add an API key for any provider in Settings to start.')}</p>
          <Link to="/settings" className="btn btn--primary btn--sm">
            <Settings size={14} /> {L('去设置 AI', 'Set up AI')}
          </Link>
        </section>
      ) : null}

      {analyzing ? (
        <div className="mission-analyzing">
          <Spinner />
          {L('教练正在整理你的表达…', 'The coach is reading your last message…')}
        </div>
      ) : null}
    </div>
  );
}

function SessionExperience({ scenario }: { scenario: Scenario }) {
  const navigate = useNavigate();
  const { locale, L } = useUiCopy();
  const profile = useAppStore((state) => state.profile);
  const settings = useAppStore((state) => state.settings);
  const conversation = useAppStore((state) => state.conversation);
  const addMessage = useAppStore((state) => state.addMessage);
  const updateMessage = useAppStore((state) => state.updateMessage);
  const setConversation = useAppStore((state) => state.setConversation);
  const toggleTask = useAppStore((state) => state.toggleTask);
  const saveSession = useAppStore((state) => state.saveSession);
  const clearConversation = useAppStore((state) => state.clearConversation);
  const addChunk = useAppStore((state) => state.addChunk);
  const addError = useAppStore((state) => state.addError);
  const pushToast = useAppStore((state) => state.pushToast);

  const language = getLanguage(profile.learningLanguage);
  const accent = getAccent(language.code, conversation.accentId);
  const emotion = EMOTION_MAP[conversation.emotion] ?? EMOTION_MAP.warm;
  const aiReady = hasAiConfig({ settings });
  const demoAvailable = scenario.demo.length > 0;
  const engine: Engine = aiReady
    ? conversation.engine === 'demo' && demoAvailable
      ? 'demo'
      : 'ai'
    : demoAvailable
      ? 'demo'
      : 'none';
  const tasks = useMemo(
    () => (scenario.tasks.length ? scenario.tasks : defaultTasksForLanguage(language.code)),
    [scenario.tasks, language.code],
  );
  const demoFinished = engine === 'demo' && conversation.demoIndex >= scenario.demo.length;
  const userTurns = conversation.messages.filter((message) => message.role === 'user').length;
  const lastAssistant = [...conversation.messages].reverse().find((message) => message.role === 'assistant');
  const lastAssistantText = lastAssistant?.text ?? '';

  const [draft, setDraft] = useState('');
  const [elapsed, setElapsed] = useState(0);
  const [shownTranslations, setShownTranslations] = useState<Set<string>>(new Set());
  const [translatingId, setTranslatingId] = useState<string | null>(null);
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [missionOpen, setMissionOpen] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [ending, setEnding] = useState(false);

  const mountedRef = useRef(true);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionStopRef = useRef<null | (() => void)>(null);
  const baseDraftRef = useRef('');
  const messagesRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const sessionChunksRef = useRef<ChunkSeed[]>([]);
  const dictationSupported = speechRecognitionAvailable();

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
      stopSpeaking();
      recognitionStopRef.current?.();
    };
  }, []);

  useEffect(() => {
    const start = conversation.startedAt ? new Date(conversation.startedAt).getTime() : Date.now();
    const tick = () => setElapsed(Math.max(0, Math.floor((Date.now() - start) / 1000)));
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [conversation.startedAt]);

  useEffect(() => {
    const container = messagesRef.current;
    if (!container) return;
    container.scrollTo({ top: container.scrollHeight, behavior: 'smooth' });
  }, [conversation.messages.length, lastAssistantText, conversation.analyzing]);

  useEffect(() => {
    const el = composerRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(140, el.scrollHeight)}px`;
  }, [draft]);

  const translationTarget = translationLocaleFor(language.code, locale);
  const translationTargetName = translationTarget === 'zh' ? 'Simplified Chinese' : 'English';

  const playMessageText = async (text: string, id: string) => {
    stopSpeaking();
    setSpeakingId(id);
    try {
      await speakText(text, { accent, settings });
    } finally {
      if (mountedRef.current) {
        setSpeakingId((current) => (current === id ? null : current));
      }
    }
  };

  const playMessage = (message: ChatMessage) => {
    if (speakingId === message.id) {
      stopSpeaking();
      setSpeakingId(null);
      return;
    }
    void playMessageText(message.text, message.id);
  };

  const autoTranslate = async (messageId: string, text: string) => {
    try {
      const result = await translateText({
        settings,
        text,
        sourceName: language.name.en,
        targetName: translationTargetName,
        uiLocale: locale,
      });
      const current = useAppStore.getState().conversation.messages.find((message) => message.id === messageId);
      if (current && !current.translation) {
        updateMessage(messageId, { translation: result.translation });
        setShownTranslations((prev) => new Set(prev).add(messageId));
      }
    } catch {
      // auto-translation is a silent nice-to-have; the learner can retry manually
    }
  };

  const handleTranslate = async (message: ChatMessage) => {
    if (message.translation) {
      setShownTranslations((prev) => {
        const next = new Set(prev);
        if (next.has(message.id)) next.delete(message.id);
        else next.add(message.id);
        return next;
      });
      return;
    }
    if (!aiReady || translatingId) {
      if (!aiReady) {
        pushToast(L('接入 AI 后可以翻译任意回复。', 'Connect an AI to translate any reply.'), 'info');
      }
      return;
    }
    setTranslatingId(message.id);
    try {
      const result = await translateText({
        settings,
        text: message.text,
        sourceName: language.name.en,
        targetName: translationTargetName,
        uiLocale: locale,
      });
      if (!mountedRef.current) return;
      updateMessage(message.id, { translation: result.translation });
      setShownTranslations((prev) => new Set(prev).add(message.id));
    } catch (error) {
      if (mountedRef.current) pushToast(friendlyAiError(error, locale), 'error');
    } finally {
      if (mountedRef.current) setTranslatingId(null);
    }
  };

  const saveArtifacts = (args: {
    userId: string;
    corrections: Correction[];
    chunks: ChunkSeed[];
    praise?: string;
  }) => {
    const { userId, corrections, chunks, praise } = args;
    updateMessage(userId, { corrections, praise: praise || undefined });
    for (const correction of corrections) {
      addError({
        wrong: correction.wrong,
        correct: correction.correct,
        explanation: correction.explanation,
        explanationEn: correction.explanationEn,
        category: correction.category,
        language: language.code,
        source: scenario.title[locale],
        sourceId: scenario.id,
      });
    }
    for (const chunk of chunks) {
      addChunk({
        text: chunk.text,
        meaning: locale === 'zh' ? chunk.meaning.zh : chunk.meaning.en,
        meaningEn: chunk.meaning.en,
        example: chunk.example,
        language: language.code,
        source: scenario.title[locale],
        sourceId: scenario.id,
        tags: [scenario.category],
      });
      if (!sessionChunksRef.current.some((item) => item.text.toLowerCase() === chunk.text.toLowerCase())) {
        sessionChunksRef.current.push(chunk);
      }
    }
    const bits: string[] = [];
    if (corrections.length) bits.push(L(`记下 ${corrections.length} 处表达`, `${corrections.length} correction${corrections.length > 1 ? 's' : ''} saved`));
    if (chunks.length) bits.push(L(`收藏 ${chunks.length} 个语块`, `${chunks.length} chunk${chunks.length > 1 ? 's' : ''} saved`));
    if (bits.length) pushToast(bits.join(' · '));
  };

  const respondDemo = async (text: string, userId: string) => {
    const state = useAppStore.getState();
    const index = state.conversation.demoIndex;
    const turn = scenario.demo[index];
    if (!turn) {
      setConversation({ pending: false });
      return;
    }
    setConversation({ pending: true, error: null, analyzing: false });
    await sleep(480);
    if (!mountedRef.current) return;
    const corrections: Correction[] = (turn.corrections ?? []).map((correction, i) => ({
      id: `corr-${Date.now().toString(36)}-${i}`,
      wrong: correction.wrong,
      correct: correction.correct,
      explanation: locale === 'zh' ? correction.explanation.zh : correction.explanation.en,
      explanationEn: correction.explanation.en,
      category: correction.category,
    }));
    const chunks: ChunkSeed[] = turn.chunks ?? [];
    const assistantId = addMessage({
      role: 'assistant',
      text: turn.reply,
      translation: translationFor(turn.replyTranslation, language.code, locale),
      engine: 'demo',
    });
    saveArtifacts({ userId, corrections, chunks });
    const latest = useAppStore.getState().conversation;
    const nextProgress = Array.from(new Set([...latest.taskProgress, ...(turn.taskId ? [turn.taskId] : [])]));
    setConversation({ demoIndex: index + 1, pending: false, taskProgress: nextProgress, analyzing: false, error: null });
    if (settings.speech.autoSpeak) void playMessageText(turn.reply, assistantId);
    if (demoFinished) {
      // no-op: demoFinished updates on the next render
    }
  };

  const respondAi = async (text: string, userId: string) => {
    const controller = new AbortController();
    abortRef.current = controller;
    const assistantId = addMessage({ role: 'assistant', text: '', translation: null, streaming: true, engine: 'ai' });
    setConversation({ pending: true, error: null, analyzing: false });
    const state = useAppStore.getState();
    const history = state.conversation.messages
      .filter((message) => message.id !== assistantId && message.text.trim().length > 0)
      .slice(-18)
      .map((message) => ({ role: message.role, content: message.text }));
    const system = roleplaySystemFor({
      scenario,
      languageCode: language.code,
      accentId: state.conversation.accentId,
      emotion: EMOTION_MAP[state.conversation.emotion] ?? emotion,
      level: state.conversation.level,
      uiLocale: locale,
      correctionStyle: settings.correctionStyle,
    });
    let full = '';
    try {
      await streamChat({
        settings,
        system,
        messages: history,
        temperature: 0.8,
        maxTokens: 620,
        signal: controller.signal,
        onDelta: (delta) => {
          full += delta;
          if (mountedRef.current) updateMessage(assistantId, { text: full });
        },
      });
      if (!mountedRef.current) return;
      if (!full.trim()) throw new AiError('The provider returned an empty reply.', 0, 'EMPTY');
      updateMessage(assistantId, { text: full, streaming: false });
      setConversation({ pending: false, analyzing: settings.autoCoach, error: null });
      if (settings.speech.autoSpeak) void playMessageText(full, assistantId);
      if (settings.autoTranslateReplies) void autoTranslate(assistantId, full);
      if (settings.autoCoach) {
        try {
          const latest = useAppStore.getState();
          const result = await analyzeLearnerTurn({
            settings,
            scenario,
            language,
            uiLocale: locale,
            level: latest.conversation.level,
            accentId: latest.conversation.accentId,
            emotion: EMOTION_MAP[latest.conversation.emotion] ?? emotion,
            messages: latest.conversation.messages,
            latestUserText: text,
            completedTaskIds: latest.conversation.taskProgress,
            signal: controller.signal,
          });
          if (!mountedRef.current) return;
          const corrections: Correction[] = result.corrections.map((correction, i) => ({
            id: `corr-${Date.now().toString(36)}-${i}`,
            wrong: correction.wrong,
            correct: correction.correct,
            explanation: correction.explanation,
            explanationEn: locale === 'en' ? correction.explanation : undefined,
            category: correction.category,
          }));
          const chunks: ChunkSeed[] = result.chunks.map((chunk) => ({
            text: chunk.text,
            meaning: { zh: chunk.meaning, en: chunk.meaning },
            example: chunk.example,
          }));
          saveArtifacts({ userId, corrections, chunks, praise: result.praise });
          const latestState = useAppStore.getState().conversation;
          setConversation({
            analyzing: false,
            taskProgress: Array.from(new Set([...latestState.taskProgress, ...result.completedTaskIds])),
          });
        } catch (error) {
          if (error instanceof DOMException && error.name === 'AbortError') return;
          if ((error as { code?: string })?.code === 'ABORT') return;
          if (mountedRef.current) {
            setConversation({ analyzing: false });
            pushToast(friendlyAiError(error, locale), 'info');
          }
        }
      }
    } catch (error) {
      if (!mountedRef.current) return;
      const aborted =
        (error instanceof DOMException && error.name === 'AbortError') ||
        (error as { code?: string })?.code === 'ABORT';
      const current = useAppStore.getState().conversation;
      setConversation({
        pending: false,
        analyzing: false,
        error: aborted ? null : friendlyAiError(error, locale),
        messages: current.messages.filter((message) => message.id !== assistantId),
      });
      if (aborted) pushToast(L('已停止生成。', 'Generation stopped.'), 'info');
    } finally {
      abortRef.current = null;
    }
  };

  const sendText = async (override?: string) => {
    if (conversation.pending || conversation.analyzing || engine === 'none' || demoFinished) return;
    const text = (override ?? draft).trim();
    if (!text) return;
    stopSpeaking();
    setSpeakingId(null);
    setDraft('');
    const userId = addMessage({ role: 'user', text, engine: engine === 'demo' ? 'demo' : 'ai' });
    setConversation({ error: null });
    if (engine === 'demo') await respondDemo(text, userId);
    else await respondAi(text, userId);
  };

  const retryLast = async () => {
    if (conversation.pending || conversation.analyzing) return;
    const lastUser = [...conversation.messages].reverse().find((message) => message.role === 'user');
    if (!lastUser) {
      setConversation({ error: null });
      return;
    }
    setConversation({ error: null });
    if (engine === 'demo') await respondDemo(lastUser.text, lastUser.id);
    else await respondAi(lastUser.text, lastUser.id);
  };

  const abortGeneration = () => {
    abortRef.current?.abort();
  };

  const finishSession = async () => {
    if (ending) return;
    if (conversation.pending || conversation.analyzing) {
      pushToast(L('等这一轮结束，再一起复盘。', 'Let this turn finish, then we’ll review.'), 'info');
      return;
    }
    setExitOpen(false);
    const state = useAppStore.getState();
    const messages = state.conversation.messages;
    const userMessages = messages.filter((message) => message.role === 'user');
    if (!userMessages.length) {
      clearConversation();
      navigate('/talk');
      return;
    }
    setEnding(true);
    stopSpeaking();
    const corrections = messages.flatMap((message) => message.corrections ?? []);
    const taskProgress = state.conversation.taskProgress;
    const doneTasks = scenario.tasks.filter((task) => taskProgress.includes(task.id));
    const totalTasks = Math.max(1, scenario.tasks.length);
    const score = Math.max(
      55,
      Math.min(
        100,
        Math.round(62 + (doneTasks.length / totalTasks) * 28 + Math.min(10, userMessages.length * 2) - Math.min(10, corrections.length * 2)),
      ),
    );
    const allDone = doneTasks.length === scenario.tasks.length && scenario.tasks.length > 0;
    let headlineText = allDone
      ? L('这一场，你把事情办成了。', 'You walked in and got it done.')
      : corrections.length
        ? L('这一场，你开口了。', 'You opened the door.')
        : L('这一场，你说得很顺。', 'You found your flow.');
    let noteText = allDone
      ? L(
          `你完成了全部 ${scenario.tasks.length} 个任务，而且一直在用${language.name[locale]}回应。${corrections.length ? `有 ${corrections.length} 处表达还可以更顺，已经放进错误语料本。` : '几乎没有需要纠正的地方。'}`,
          `You completed all ${scenario.tasks.length} tasks and kept responding in ${language.name.en}. ${corrections.length ? `${corrections.length} phrase${corrections.length > 1 ? 's' : ''} could flow more naturally — they’re in your error notebook.` : 'Hardly anything needed fixing.'}`,
        )
      : L(
          `你完成了 ${doneTasks.length}/${scenario.tasks.length} 个任务，留下了 ${corrections.length} 处可以再顺一遍的表达。它们已经进入错误语料本，下一次开口会更稳。`,
          `You completed ${doneTasks.length}/${scenario.tasks.length} tasks and left ${corrections.length} phrase${corrections.length === 1 ? '' : 's'} to polish. They’re in your error notebook for next time.`,
        );
    let strengths: string[] = doneTasks.slice(0, 2).map((task) => task.label[locale]);
    if (!strengths.length) strengths = [L('愿意开口，把对话撑到了最后', 'You kept the conversation going')];
    let focus: string[] = corrections.length
      ? [L('把错误语料本里的表达再顺一遍', 'Polish the phrases in your error notebook')]
      : [L('下一次多追问一句，让对话再长一点', 'Ask one more follow-up next time')];

    if (aiReady) {
      try {
        const insight = await generateSessionInsight({
          settings,
          scenario,
          language,
          uiLocale: locale,
          messages,
          corrections: corrections.map((correction) => ({
            wrong: correction.wrong,
            correct: correction.correct,
            explanation: correction.explanation,
          })),
          tasks: scenario.tasks.map((task) => ({
            label: task.label[locale],
            done: taskProgress.includes(task.id),
          })),
          turns: userMessages.length,
        });
        if (insight.headline?.zh || insight.headline?.en) headlineText = insight.headline[locale] || headlineText;
        if (insight.note?.zh || insight.note?.en) noteText = insight.note[locale] || noteText;
        if (insight.strengths?.length) strengths = insight.strengths;
        if (insight.focus?.length) focus = insight.focus;
      } catch {
        // The local recap is complete on its own; ignore AI summary failures.
      }
    }
    if (!mountedRef.current) return;
    const record: SessionRecord = {
      id: `session-${Date.now().toString(36)}`,
      scenarioId: scenario.id,
      scenarioTitle: scenario.title,
      personaName: scenario.persona.name,
      language: language.code,
      accentId: state.conversation.accentId,
      emotion: state.conversation.emotion,
      startedAt: state.conversation.startedAt ?? new Date().toISOString(),
      endedAt: new Date().toISOString(),
      turns: userMessages.length,
      score,
      taskProgress,
      tasks: scenario.tasks,
      corrections,
      chunks: [...sessionChunksRef.current],
      note: { zh: noteText, en: noteText },
      headline: { zh: headlineText, en: headlineText },
      strengths,
      focus,
      engine: engine === 'demo' ? 'demo' : 'ai',
    };
    saveSession(record);
    setEnding(false);
    navigate('/talk/recap');
  };

  const handleBack = () => {
    if (userTurns === 0) {
      clearConversation();
      navigate('/talk');
      return;
    }
    setExitOpen(true);
  };

  const leaveWithoutSaving = () => {
    abortRef.current?.abort();
    stopSpeaking();
    recognitionStopRef.current?.();
    clearConversation();
    navigate('/talk');
  };

  const switchToAi = () => {
    if (!aiReady) return;
    setConversation({ engine: 'ai', error: null });
    pushToast(L('已切换到 AI，继续聊吧。', 'Switched to AI — carry on.'));
  };

  const toggleDictation = () => {
    if (listening) {
      recognitionStopRef.current?.();
      recognitionStopRef.current = null;
      setListening(false);
      return;
    }
    if (conversation.pending || conversation.analyzing || engine === 'none' || demoFinished) return;
    baseDraftRef.current = draft.trim();
    const stop = startDictation(accent.speechLang, {
      onInterim: (text) => {
        const base = baseDraftRef.current;
        setDraft(`${base}${base && text ? ' ' : ''}${text}`);
      },
      onFinal: (text) => {
        const base = baseDraftRef.current;
        setDraft(`${base}${base && text ? ' ' : ''}${text}`);
      },
      onError: (error) => {
        if (error === 'aborted') return;
        const message =
          error === 'not-allowed' || error === 'service-not-allowed'
            ? L('麦克风权限被拒绝。请在浏览器地址栏允许麦克风后重试。', 'Microphone permission was denied. Allow it in your browser and try again.')
            : error === 'no-speech'
              ? L('没有听到声音，再试一次？', 'I didn’t hear anything — try again?')
              : error === 'network'
                ? L('语音识别需要网络连接。', 'Speech recognition needs a network connection.')
                : L('语音识别暂时不可用，先打字吧。', 'Speech recognition is unavailable — type instead.');
        pushToast(message, 'info');
      },
      onEnd: () => {
        setListening(false);
        recognitionStopRef.current = null;
      },
    });
    if (!stop) {
      pushToast(L('当前浏览器不支持语音输入，可以试试 Chrome / Edge。', 'This browser doesn’t support voice input — try Chrome or Edge.'), 'info');
      return;
    }
    recognitionStopRef.current = stop;
    setListening(true);
  };

  const composerDisabled = engine === 'none' || demoFinished || conversation.pending || conversation.analyzing;
  const starters =
    engine === 'demo'
      ? scenario.demo[conversation.demoIndex]
        ? [{ text: scenario.demo[conversation.demoIndex].user, translation: undefined as LocalizedText | undefined }]
        : []
      : userTurns === 0
        ? scenario.starters
        : [];

  const emotionDef = EMOTION_MAP[conversation.emotion] ?? EMOTION_MAP.warm;
  const progressPercent = tasks.length
    ? Math.round((tasks.filter((task) => conversation.taskProgress.includes(task.id)).length / tasks.length) * 100)
    : 0;

  return (
    <div className="session-page">
      <div className="session-head">
        <div className="session-head__left">
          <button type="button" className="icon-btn icon-btn--bordered" onClick={handleBack} aria-label={L('返回对话大厅', 'Back to talk')}>
            <ArrowLeft size={18} />
          </button>
          <div className="session-head__title">
            <div className="eyebrow">
              {L('沉浸对话', 'ROLEPLAY')} · {scenario.persona.name} · {accent.label[locale]}
            </div>
            <h1>{scenario.title[locale]}</h1>
          </div>
        </div>
        <div className="session-head__right">
          <span className="session-timer">
            <Clock size={14} /> {formatDuration(elapsed)}
          </span>
          <button type="button" className="btn btn--ghost btn--sm session-mobile-mission" onClick={() => setMissionOpen(true)}>
            <ListChecks size={15} />
            {L('任务', 'Mission')} {tasks.filter((task) => conversation.taskProgress.includes(task.id)).length}/{tasks.length}
          </button>
          <button
            type="button"
            className="btn btn--primary btn--sm"
            onClick={() => void finishSession()}
            disabled={ending || conversation.pending || conversation.analyzing}
          >
            {ending ? <Spinner /> : null}
            {L('结束并复盘', 'End & review')}
          </button>
        </div>
      </div>

      <div className="session-grid">
        <section className="session-chat card" aria-label={L('对话内容', 'Conversation')}>
          <div className="session-chat__top">
            <div className="session-chat__who">
              <Avatar name={scenario.persona.name} avatar={scenario.persona.avatar} size="md" tone="gold" />
              <div>
                <strong>{scenario.persona.name}</strong>
                <span>{scenario.persona.role[locale]} · {emotionDef.emoji} {emotionDef.label[locale]}</span>
              </div>
            </div>
            <span className={`session-engine-pill ${engine === 'ai' ? 'session-engine-pill--ai' : ''}`}>
              <span className="session-engine-dot" />
              {engine === 'ai' ? L('AI 母语者', 'AI native speaker') : engine === 'demo' ? L('离线示范', 'Offline demo') : L('未连接', 'Not connected')}
            </span>
          </div>

          <div className="session-messages" ref={messagesRef}>
            <div className="session-messages__inner">
              {conversation.messages.map((message) => {
                const isAssistant = message.role === 'assistant';
                const showTranslation = shownTranslations.has(message.id) && Boolean(message.translation);
                return (
                  <div key={message.id} className={`session-msg ${isAssistant ? 'session-msg--assistant' : 'session-msg--user'}`}>
                    {isAssistant ? (
                      <Avatar name={scenario.persona.name} avatar={scenario.persona.avatar} size="sm" tone="gold" className="session-msg__avatar" />
                    ) : null}
                    <div className="session-msg__col">
                      {isAssistant ? (
                        <div className="session-msg__meta">
                          <strong>{scenario.persona.name}</strong>
                          <span>{scenario.persona.role[locale]}</span>
                        </div>
                      ) : null}
                      <div className={`session-bubble ${isAssistant ? 'session-bubble--assistant' : 'session-bubble--user'}`}>
                        {message.text ? (
                          <span style={{ whiteSpace: 'pre-wrap' }}>{message.text}</span>
                        ) : (
                          <span className="session-typing" aria-label={L('正在输入', 'Typing')}>
                            <span />
                            <span />
                            <span />
                          </span>
                        )}
                        {message.streaming && message.text ? <span className="session-cursor" aria-hidden="true" /> : null}
                      </div>

                      {isAssistant && !message.streaming ? (
                        <div className="session-msg__tools">
                          <button type="button" className="session-tool" onClick={() => playMessage(message)} aria-label={L('朗读回复', 'Play reply')}>
                            {speakingId === message.id ? <VolumeX size={14} /> : <Volume2 size={14} />}
                            {speakingId === message.id ? L('停止', 'Stop') : L('听一下', 'Listen')}
                          </button>
                          {message.translation || aiReady ? (
                            <button
                              type="button"
                              className="session-tool"
                              onClick={() => void handleTranslate(message)}
                              aria-label={L('显示或隐藏翻译', 'Show or hide translation')}
                              disabled={translatingId === message.id}
                            >
                              {translatingId === message.id ? <Spinner /> : <Languages size={14} />}
                              {showTranslation ? L('隐藏翻译', 'Hide translation') : L('看翻译', 'Translate')}
                            </button>
                          ) : null}
                          {message.engine === 'demo' ? (
                            <span className="session-demo-tag">
                              <Sparkles size={11} /> {L('示范剧本', 'Scripted demo')}
                            </span>
                          ) : null}
                        </div>
                      ) : null}

                      {showTranslation && message.translation ? (
                        <div className="session-translation">{message.translation}</div>
                      ) : null}

                      {!isAssistant && message.praise ? (
                        <div className="session-praise">
                          <Sparkles size={13} />
                          <span>{message.praise}</span>
                        </div>
                      ) : null}

                      {!isAssistant && message.corrections && message.corrections.length > 0 ? (
                        <div className="session-corrections">
                          <div className="session-corrections__label">
                            <Sparkles size={12} /> {L('教练顺手帮你顺了一下', 'A gentle nudge from your coach')}
                          </div>
                          {message.corrections.map((correction) => {
                            const category = ERROR_CATEGORY_MAP[correction.category];
                            const explanation =
                              locale === 'en' && correction.explanationEn ? correction.explanationEn : correction.explanation;
                            return (
                              <div
                                key={correction.id}
                                className="session-correction"
                                style={{ borderLeftColor: category?.color ?? 'var(--accent)' }}
                              >
                                <div className="session-correction__row">
                                  <span className="session-correction__wrong">{correction.wrong}</span>
                                  <ArrowRight size={13} />
                                  <span className="session-correction__correct">{correction.correct}</span>
                                </div>
                                <p>{explanation}</p>
                                <span className="session-correction__cat">{category?.label[locale] ?? correction.category}</span>
                              </div>
                            );
                          })}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}

              {conversation.error ? (
                <div className="session-error" role="alert">
                  <AlertCircle size={18} />
                  <div>
                    <strong>{L('这一句没接上。', 'That reply didn’t come through.')}</strong>
                    <p>{conversation.error}</p>
                    <div className="session-error__actions">
                      <button type="button" className="btn btn--secondary btn--sm" onClick={() => void retryLast()}>
                        <RotateCcw size={13} /> {L('再试一次', 'Try again')}
                      </button>
                      <Link to="/settings" className="btn btn--ghost btn--sm">
                        <Settings size={13} /> {L('检查 AI 设置', 'Check AI settings')}
                      </Link>
                    </div>
                  </div>
                </div>
              ) : null}

              {demoFinished && !conversation.pending ? (
                <div className="session-demo-end">
                  <div className="session-demo-end__icon">
                    <Sparkles size={20} />
                  </div>
                  <div>
                    <strong>{L('示范剧本到这里，刚好收个尾。', 'That’s the end of the scripted scene.')}</strong>
                    <p>
                      {L(
                        '你可以现在结束并看复盘，或者接入 AI 把这场对话继续聊下去。',
                        'End here and see your recap, or connect an AI and keep the conversation going.',
                      )}
                    </p>
                  </div>
                  <div className="session-demo-end__actions">
                    {aiReady ? (
                      <button type="button" className="btn btn--secondary btn--sm" onClick={switchToAi}>
                        <Sparkles size={14} /> {L('切换到 AI 继续', 'Switch to AI')}
                      </button>
                    ) : (
                      <Link to="/settings" className="btn btn--secondary btn--sm">
                        <Settings size={14} /> {L('接入 AI 继续', 'Connect AI')}
                      </Link>
                    )}
                    <button type="button" className="btn btn--primary btn--sm" onClick={() => void finishSession()}>
                      {L('结束并复盘', 'End & review')} <ArrowRight size={14} />
                    </button>
                  </div>
                </div>
              ) : null}

              <div ref={messagesEndRef} />
            </div>
          </div>

          {engine === 'none' ? (
            <div className="session-connect">
              <div className="session-connect__icon"><Sparkles size={20} /></div>
              <div>
                <strong>{L('接入一个 AI 模型，就能开始自由对话。', 'Connect an AI model to start talking freely.')}</strong>
                <p>{L('支持 DeepSeek、OpenAI、Claude、Gemini、通义千问、Kimi、蚂蚁数科 DTMaaS、Ollama 等 16 家。你的 Key 只保存在本机。', 'Works with DeepSeek, OpenAI, Claude, Gemini, Qwen, Kimi, Ant Digital DTMaaS, Ollama and more — your key stays on this device.')}</p>
              </div>
              <Link to="/settings" className="btn btn--primary btn--sm">
                <Settings size={14} /> {L('去设置 AI', 'Set up AI')}
              </Link>
            </div>
          ) : (
            <>
              {starters.length > 0 && !demoFinished ? (
                <div className="session-starters">
                  <span className="session-starters__label">
                    {engine === 'demo' ? L('可以这样说：', 'Try saying:') : L('不知道怎么开头？试试：', 'Not sure how to start? Try:')}
                  </span>
                  {starters.map((starter) => (
                    <button
                      key={starter.text}
                      type="button"
                      className="session-starter"
                      onClick={() => {
                        setDraft(starter.text);
                        composerRef.current?.focus();
                      }}
                    >
                      {starter.text}
                      <ArrowRight size={12} />
                    </button>
                  ))}
                </div>
              ) : null}

              <div className="session-composer">
                <div className={`session-composer__box ${listening ? 'session-composer__box--listening' : ''}`}>
                  <textarea
                    ref={composerRef}
                    className="session-composer__input"
                    value={draft}
                    rows={1}
                    placeholder={
                      engine === 'demo' && !aiReady
                        ? L('用一句自然的话回应…（离线示范）', 'Reply naturally… (offline demo)')
                        : L(`用${language.name.zh}说点什么…`, `Say something in ${language.nativeName}…`)
                    }
                    aria-label={L('输入你的回复', 'Write your reply')}
                    disabled={composerDisabled}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                        event.preventDefault();
                        void sendText();
                      }
                    }}
                  />
                  <div className="session-composer__actions">
                    {dictationSupported ? (
                      <button
                        type="button"
                        className={`session-mic ${listening ? 'session-mic--on' : ''}`}
                        onClick={toggleDictation}
                        disabled={composerDisabled && !listening}
                        aria-label={listening ? L('停止语音输入', 'Stop dictation') : L('语音输入', 'Dictate')}
                        title={listening ? L('停止语音输入', 'Stop dictation') : L('语音输入', 'Dictate')}
                      >
                        <Mic size={17} />
                      </button>
                    ) : null}
                    {conversation.pending ? (
                      <button
                        type="button"
                        className="session-send session-send--stop"
                        onClick={abortGeneration}
                        aria-label={L('停止生成', 'Stop generating')}
                        title={L('停止生成', 'Stop generating')}
                      >
                        <Square size={14} fill="currentColor" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="session-send"
                        onClick={() => void sendText()}
                        disabled={composerDisabled || !draft.trim()}
                        aria-label={L('发送', 'Send')}
                        title={L('发送', 'Send')}
                      >
                        {conversation.analyzing ? <Spinner /> : <Send size={16} />}
                      </button>
                    )}
                  </div>
                </div>
                <div className="session-composer__foot">
                  <span>
                    {conversation.pending
                      ? L('正在组织语言…', 'Finding the words…')
                      : conversation.analyzing
                        ? L('教练在整理你的表达…', 'The coach is reading your message…')
                        : listening
                          ? L('正在听你说…', 'Listening…')
                          : L('Enter 发送 · Shift+Enter 换行', 'Enter to send · Shift+Enter for a new line')}
                  </span>
                  {engine === 'demo' && !aiReady ? (
                    <Link to="/settings" className="session-composer__link">
                      {L('接入 AI 自由对话', 'Connect AI for free talk')} <ArrowRight size={12} />
                    </Link>
                  ) : (
                    <span className="session-composer__hint">
                      {L('慢一点也没关系，说完整就好。', 'Take your time. Finish the thought.')}
                    </span>
                  )}
                </div>
              </div>
            </>
          )}
        </section>

        <aside className="session-rail" aria-label={L('任务与人物', 'Mission and persona')}>
          <MissionPanel
            scenario={scenario}
            tasks={tasks}
            language={language}
            accentId={conversation.accentId}
            emotionId={conversation.emotion}
            taskProgress={conversation.taskProgress}
            engine={engine}
            aiReady={aiReady}
            demoFinished={demoFinished}
            analyzing={conversation.analyzing}
            onEmotionChange={(next) => setConversation({ emotion: next })}
            onAccentChange={(next) => setConversation({ accentId: next })}
            onToggleTask={toggleTask}
            onSwitchToAi={switchToAi}
          />
        </aside>
      </div>

      <Modal
        open={missionOpen}
        onClose={() => setMissionOpen(false)}
        title={L('这场对话的任务', 'Your mission')}
        wide
      >
        <MissionPanel
          scenario={scenario}
          tasks={tasks}
          language={language}
          accentId={conversation.accentId}
          emotionId={conversation.emotion}
          taskProgress={conversation.taskProgress}
          engine={engine}
          aiReady={aiReady}
          demoFinished={demoFinished}
          analyzing={conversation.analyzing}
          onEmotionChange={(next) => setConversation({ emotion: next })}
          onAccentChange={(next) => setConversation({ accentId: next })}
          onToggleTask={toggleTask}
          onSwitchToAi={switchToAi}
          compact
        />
      </Modal>

      <Modal
        open={exitOpen}
        onClose={() => setExitOpen(false)}
        title={L('要先离开这一场吗？', 'Leave this scene?')}
        footer={
          <>
            <button type="button" className="btn btn--ghost" onClick={() => setExitOpen(false)}>
              {L('继续聊', 'Keep talking')}
            </button>
            <button type="button" className="btn btn--danger" onClick={leaveWithoutSaving}>
              {L('不保存，离开', 'Leave without saving')}
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void finishSession()}
              disabled={conversation.pending || conversation.analyzing}
            >
              {L('结束并复盘', 'End & review')}
              <ArrowRight size={15} />
            </button>
          </>
        }
      >
        <p style={{ color: 'var(--muted)', fontSize: 13.5, lineHeight: 1.65 }}>
          {L(
            '离开后，这一场尚未保存的对话、纠错和语块都会消失。已经自动收进语料本的内容会保留。',
            'If you leave, this unsaved conversation and its recap will be lost. Corrections and chunks already collected stay in your notebooks.',
          )}
        </p>
      </Modal>

      <Modal
        open={ending}
        onClose={() => undefined}
        title={L('正在整理这一场…', 'Writing your notes…')}
      >
        <div className="session-ending">
          <Spinner large />
          <p>
            {L(
              '教练正在把这一场对话收成：任务完成度、错误语料与可以带走的语块。',
              'The coach is turning this scene into your task progress, corrections and chunks to keep.',
            )}
          </p>
        </div>
      </Modal>
    </div>
  );
}
