import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import {
  AlertCircle,
  ArrowRight,
  ArrowUpRight,
  AudioLines,
  BadgeCheck,
  BookMarked,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  Cloud,
  Cpu,
  Database,
  Download,
  Eye,
  EyeOff,
  FileJson,
  Globe,
  GraduationCap,
  HardDrive,
  Heart,
  Info,
  KeyRound,
  Languages,
  Lock,
  MessageCircle,
  MonitorSmartphone,
  Moon,
  Network,
  Palette,
  Play,
  PlugZap,
  Radio,
  RefreshCw,
  RotateCcw,
  Server,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Square,
  Sun,
  Target,
  Trash2,
  Upload,
  Volume2,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { BrandMark } from '../components/Logo';
import { Avatar, Modal, Spinner, Toggle, useOnlineStatus } from '../components/ui';
import { CEFR_LEVELS, LEVEL_LABELS } from '../data/catalog';
import { LANGUAGES, getAccent, getLanguage } from '../data/languages';
import { PROVIDERS } from '../data/providers';
import { friendlyAiError, testConnection } from '../lib/ai';
import { browserSpeechAvailable, speakText, stopSpeaking } from '../lib/audio';
import { ensureGateway, invalidateGateway } from '../lib/gateway';
import { downloadJson, formatBytes, storageEstimate } from '../lib/offline';
import { localized, useUiCopy } from '../lib/ui';
import { getActiveConnection, hasAiConfig, useAppStore } from '../store';
import type {
  AppSettings,
  Cefr,
  Chunk,
  CustomContent,
  DictionarySettings,
  ErrorEntry,
  InstalledPack,
  LanguageCode,
  Profile,
  Progress,
  ProviderDef,
  SessionRecord,
  SpeechSettings,
  UiLocale,
} from '../types';
import './settings.css';

/* ------------------------------------------------------------------ */
/* Static reference data                                               */
/* ------------------------------------------------------------------ */

type TabId = 'ai' | 'voice' | 'learning' | 'data';
type ProviderFilter = 'all' | 'cn' | 'global' | 'local';
type GwStatus = 'checking' | 'found' | 'missing';
type VoiceId = SpeechSettings['provider'];
type DictSource = 'dictionaryapi' | 'wiktionary';
type IconType = typeof Cpu;

const TAB_IDS: TabId[] = ['ai', 'voice', 'learning', 'data'];

const TAB_SPECS: Array<{ id: TabId; zh: string; en: string; icon: IconType }> = [
  { id: 'ai', zh: 'AI 模型', en: 'AI models', icon: Cpu },
  { id: 'voice', zh: '声音与词典', en: 'Voice & dictionary', icon: Volume2 },
  { id: 'learning', zh: '学习偏好', en: 'Learning', icon: GraduationCap },
  { id: 'data', zh: '数据与隐私', en: 'Data & privacy', icon: ShieldCheck },
];

const PROVIDER_FILTERS: Array<{ id: ProviderFilter; zh: string; en: string }> = [
  { id: 'all', zh: '全部', en: 'All' },
  { id: 'cn', zh: '国内', en: 'China' },
  { id: 'global', zh: '海外', en: 'Global' },
  { id: 'local', zh: '本地', en: 'Local' },
];

const REGION_LABELS: Record<ProviderDef['region'], { zh: string; en: string }> = {
  cn: { zh: '国内', en: 'China' },
  global: { zh: '海外', en: 'Global' },
  local: { zh: '本地', en: 'Local' },
};

const DAILY_GOALS = [10, 15, 20, 30, 45, 60];

const APP_VERSION = '0.1.0';
const GITHUB_URL = 'https://github.com/mpypentakill-cloud/lingoloom';
const PROVIDERS_DOC_URL = `${GITHUB_URL}/blob/main/docs/PROVIDERS.md`;
const GATEWAY_DOC_URL = `${GITHUB_URL}/blob/main/docs/GATEWAY_CONTRACT.md`;
const SERVER_README_URL = `${GITHUB_URL}/blob/main/server/README.md`;
const CONTENT_SCHEMA_URL = `${GITHUB_URL}/blob/main/docs/CONTENT_SCHEMA.md`;
const STORAGE_KEY = 'lingoloom-state-v1';

const VOICE_PREVIEW: Record<LanguageCode, string> = {
  en: "Hello — it's lovely to meet you.",
  es: 'Hola, encantado de conocerte.',
  zh: '你好，很高兴认识你。',
  ja: 'こんにちは、はじめまして。',
  fr: 'Bonjour, ravi de vous rencontrer.',
  de: 'Hallo, schön, dich kennenzulernen.',
  ko: '안녕하세요, 만나서 반가워요.',
  it: 'Ciao, piacere di conoscerti.',
  pt: 'Olá, prazer em conhecê-lo.',
};

interface SpeechOption {
  id: VoiceId;
  zh: string;
  en: string;
  descZh: string;
  descEn: string;
  icon: IconType;
  needsGateway: boolean;
}

const SPEECH_OPTIONS: SpeechOption[] = [
  {
    id: 'browser',
    zh: '浏览器 Web Speech',
    en: 'Browser Web Speech',
    descZh: '系统自带的语音合成。已安装对应语言的语音包时，可离线朗读。',
    descEn: 'The system’s built-in speech synthesis. Works offline when a matching voice is installed.',
    icon: MonitorSmartphone,
    needsGateway: false,
  },
  {
    id: 'edge',
    zh: 'Edge TTS',
    en: 'Edge TTS',
    descZh: '自然细腻的神经网络语音，由网关调用 edge-tts，需要网络。',
    descEn: 'Natural neural voices, generated on your gateway with edge-tts. Needs network.',
    icon: AudioLines,
    needsGateway: true,
  },
  {
    id: 'gtts',
    zh: 'gTTS',
    en: 'gTTS',
    descZh: 'Google 翻译语音，稳定通用，由网关调用 gTTS，需要网络。',
    descEn: 'Google Translate’s voice via the gateway’s gTTS adapter. Needs network.',
    icon: Cloud,
    needsGateway: true,
  },
  {
    id: 'espeak',
    zh: 'eSpeak NG',
    en: 'eSpeak NG',
    descZh: '轻量合成，在网关所在机器上运行，需要已安装 eSpeak NG。',
    descEn: 'Lightweight synthesis on the gateway machine; requires eSpeak NG to be installed.',
    icon: Radio,
    needsGateway: true,
  },
];

interface Integration {
  name: string;
  zh: string;
  en: string;
  kind: 'TTS' | 'ASR';
}

const LIVE_INTEGRATIONS: Integration[] = [
  { name: 'Browser Web Speech', zh: '浏览器语音合成', en: 'Browser speech synthesis', kind: 'TTS' },
  { name: 'Edge TTS', zh: '微软 Edge 神经网络语音', en: 'Microsoft Edge neural voices', kind: 'TTS' },
  { name: 'gTTS', zh: 'Google 翻译语音', en: 'Google Translate voice', kind: 'TTS' },
  { name: 'eSpeak NG', zh: '轻量离线合成', en: 'Lightweight offline synthesis', kind: 'TTS' },
  { name: 'Browser dictation', zh: '浏览器听写 · Web Speech API', en: 'Browser dictation · Web Speech API', kind: 'ASR' },
];

const PLANNED_INTEGRATIONS: Integration[] = [
  { name: 'Qwen3-TTS', zh: '通义千问语音合成', en: 'Qwen speech synthesis', kind: 'TTS' },
  { name: 'Seed TTS 3.0', zh: '豆包语音合成', en: 'Seed speech synthesis', kind: 'TTS' },
  { name: 'MiMo-V2-TTS', zh: '小米 MiMo 语音合成', en: 'Xiaomi MiMo speech synthesis', kind: 'TTS' },
  { name: '乡音阁', zh: '方言语音', en: 'Xiangyin Ge dialect voices', kind: 'TTS' },
  { name: '腾讯混元 Hy ASR 3.0', zh: '腾讯混元语音识别', en: 'Tencent Hunyuan speech recognition', kind: 'ASR' },
];

const DICTIONARY_OPTIONS: Array<{
  id: DictSource;
  name: string;
  badgeZh: string;
  badgeEn: string;
  descZh: string;
  descEn: string;
}> = [
  {
    id: 'dictionaryapi',
    name: 'dictionaryapi.dev',
    badgeZh: '仅英语',
    badgeEn: 'English only',
    descZh: 'Free Dictionary API：英语释义、音标与例句；需要联网。',
    descEn: 'Free Dictionary API: English definitions, phonetics and examples. Needs network.',
  },
  {
    id: 'wiktionary',
    name: 'Wiktionary',
    badgeZh: '多语言',
    badgeEn: 'Multilingual',
    descZh: '维基词典：覆盖多种语言，词条丰富；需要联网。',
    descEn: 'Wiktionary: broad, multilingual coverage. Needs network.',
  },
];

type CreditStatus = 'live' | 'reference' | 'planned';

interface Credit {
  name: string;
  noteZh: string;
  noteEn: string;
  status: CreditStatus;
}

const DICTIONARY_CREDITS: Credit[] = [
  { name: 'Wiktionary', noteZh: 'CC BY-SA · 在线词典', noteEn: 'CC BY-SA · online dictionary', status: 'live' },
  {
    name: 'dictionaryapi.dev',
    noteZh: 'Free Dictionary API · 英语在线词典',
    noteEn: 'Free Dictionary API · English online dictionary',
    status: 'live',
  },
  { name: 'dic.cantonese.top', noteZh: '粤语词典参考资料', noteEn: 'Cantonese dictionary reference', status: 'reference' },
  { name: 'kfcd/yyzd', noteZh: 'CC BY 3.0 · 词典参考资料', noteEn: 'CC BY 3.0 · dictionary reference', status: 'reference' },
  { name: 'api.wpcy.com', noteZh: '词典参考资料', noteEn: 'Dictionary reference', status: 'reference' },
  { name: 'Oxford Dictionaries API', noteZh: '预留接口 · 尚未接入', noteEn: 'Reserved · not wired', status: 'planned' },
  { name: 'FunTranslations API', noteZh: '调研来源 · 尚未接入', noteEn: 'Research source · not wired', status: 'planned' },
  { name: 'HablaFlow', noteZh: '调研来源 · 尚未接入', noteEn: 'Research source · not wired', status: 'planned' },
];

const CREDIT_STATUS_LABELS: Record<CreditStatus, { zh: string; en: string }> = {
  live: { zh: '已接入', en: 'Live' },
  reference: { zh: '资料', en: 'Reference' },
  planned: { zh: '预留', en: 'Planned' },
};

/* ------------------------------------------------------------------ */
/* Backup helpers                                                      */
/* ------------------------------------------------------------------ */

interface ParsedBackup {
  version: number;
  exportedAt?: string;
  profile: Profile;
  settings?: AppSettings;
  progress: Progress;
  chunks: Chunk[];
  errors: ErrorEntry[];
  sessions: SessionRecord[];
  installedPacks?: InstalledPack[];
  customContent?: CustomContent;
  lastSession?: SessionRecord | null;
}

type ConfirmState =
  | { kind: 'import'; fileName: string; backup: ParsedBackup }
  | { kind: 'demo' }
  | { kind: 'blank' }
  | null;

type TestResult =
  | { ok: true; reply: string; ms: number; provider: string; model: string }
  | { ok: false; message: string }
  | null;

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

function backupFilename(date: Date): string {
  return `lingoloom-backup-${date.getFullYear()}${pad2(date.getMonth() + 1)}${pad2(date.getDate())}.json`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function formatStorageBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes >= 1024 ** 3) {
    const gb = bytes / 1024 ** 3;
    return `${gb.toFixed(gb >= 10 ? 0 : 1)} GB`;
  }
  return formatBytes(bytes);
}

function formatRate(rate: number): string {
  const rounded = Math.round(rate * 100) / 100;
  return `${rounded.toFixed(2).replace(/0$/, '')}×`;
}

function formatStamp(iso: string | undefined, locale: UiLocale): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : 'en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 16).replace('T', ' ');
  }
}

function languageNameOf(code: unknown, locale: UiLocale): string {
  if (typeof code !== 'string') return '';
  const def = LANGUAGES.find((item) => item.code === code);
  return def ? def.name[locale] : code;
}

/** Strip every secret before a backup ever leaves the browser. */
function redactSettings(settings: AppSettings): AppSettings {
  const connections: AppSettings['connections'] = {};
  for (const [id, connection] of Object.entries(settings.connections ?? {})) {
    connections[id] = { ...connection, apiKey: '' };
  }
  return {
    ...settings,
    connections,
    gatewayToken: '',
    dictionary: { ...settings.dictionary, oxfordAppId: '', oxfordAppKey: '' },
  };
}

/** When importing, keep any key that is already on this device if the backup has none. */
function mergeImportedSettings(imported: AppSettings | undefined, current: AppSettings): AppSettings | undefined {
  if (!imported) return undefined;
  const connections: AppSettings['connections'] = {};
  for (const [id, connection] of Object.entries(imported.connections ?? {})) {
    if (isRecord(connection)) connections[id] = { ...(connection as AppSettings['connections'][string]) };
  }
  for (const [id, existing] of Object.entries(current.connections ?? {})) {
    if (!existing) continue;
    const incoming = connections[id];
    if (!incoming) {
      connections[id] = { ...existing };
      continue;
    }
    if (!incoming.apiKey && existing.apiKey) connections[id] = { ...incoming, apiKey: existing.apiKey };
  }
  const incomingDictionary = imported.dictionary ?? ({} as DictionarySettings);
  const incomingSpeech = imported.speech ?? ({} as SpeechSettings);
  return {
    ...imported,
    connections,
    speech: incomingSpeech,
    dictionary: {
      ...incomingDictionary,
      oxfordAppId: incomingDictionary.oxfordAppId?.trim()
        ? incomingDictionary.oxfordAppId
        : current.dictionary.oxfordAppId,
      oxfordAppKey: incomingDictionary.oxfordAppKey?.trim()
        ? incomingDictionary.oxfordAppKey
        : current.dictionary.oxfordAppKey,
    },
    gatewayToken: imported.gatewayToken?.trim() ? imported.gatewayToken : current.gatewayToken,
  };
}

function parseBackup(
  raw: unknown,
  locale: UiLocale,
): { ok: true; backup: ParsedBackup } | { ok: false; error: string } {
  const zh = locale === 'zh';
  const fail = (zhMsg: string, enMsg: string) => ({ ok: false as const, error: zh ? zhMsg : enMsg });

  if (!isRecord(raw)) return fail('备份内容不是有效的对象。', 'The backup is not a valid JSON object.');
  if (raw.version !== undefined && raw.version !== 1) {
    return fail(
      '不支持的备份版本。请使用 LingoLoom 导出的 version 1 备份。',
      'Unsupported backup version. Use a version 1 backup exported by LingoLoom.',
    );
  }
  if (!isRecord(raw.profile) || typeof raw.profile.name !== 'string') {
    return fail('备份缺少有效的档案（profile）。', 'The backup is missing a valid profile.');
  }
  if (!isRecord(raw.progress)) {
    return fail('备份缺少学习进度（progress）。', 'The backup is missing learning progress.');
  }
  const progress = raw.progress as unknown as Progress;
  if (!isRecord(progress.activity) || !isRecord(progress.lessonProgress) || !Array.isArray(progress.completedLessonIds)) {
    return fail('备份中的学习进度格式不完整。', 'The learning progress in this backup is incomplete.');
  }
  if (!Array.isArray(raw.chunks)) return fail('备份缺少语块列表（chunks）。', 'The backup is missing the chunks list.');
  if (!Array.isArray(raw.errors)) return fail('备份缺少错题列表（errors）。', 'The backup is missing the errors list.');
  if (!Array.isArray(raw.sessions)) return fail('备份缺少对话记录（sessions）。', 'The backup is missing the sessions list.');
  if (raw.settings !== undefined && !isRecord(raw.settings)) {
    return fail('备份中的设置格式不正确。', 'The settings in this backup are malformed.');
  }
  if (
    isRecord(raw.settings) &&
    raw.settings.connections !== undefined &&
    !isRecord(raw.settings.connections)
  ) {
    return fail('备份中的供应商设置格式不正确。', 'The provider settings in this backup are malformed.');
  }
  if (raw.installedPacks !== undefined && !Array.isArray(raw.installedPacks)) {
    return fail('备份中的离线包列表格式不正确。', 'The installed packs list in this backup is malformed.');
  }
  let customContent: CustomContent | undefined;
  if (raw.customContent !== undefined) {
    if (
      !isRecord(raw.customContent) ||
      !Array.isArray(raw.customContent.lessons) ||
      !Array.isArray(raw.customContent.lexicon) ||
      !Array.isArray(raw.customContent.scenarios)
    ) {
      return fail('备份中的自定义内容格式不正确。', 'The custom content in this backup is malformed.');
    }
    customContent = raw.customContent as unknown as CustomContent;
  }
  if (raw.lastSession !== undefined && raw.lastSession !== null && !isRecord(raw.lastSession)) {
    return fail('备份中的最近一次对话记录格式不正确。', 'The last-session data in this backup is malformed.');
  }

  return {
    ok: true,
    backup: {
      version: 1,
      exportedAt: typeof raw.exportedAt === 'string' ? raw.exportedAt : undefined,
      profile: raw.profile as unknown as Profile,
      settings: raw.settings as unknown as AppSettings | undefined,
      progress,
      chunks: raw.chunks as Chunk[],
      errors: raw.errors as ErrorEntry[],
      sessions: raw.sessions as SessionRecord[],
      installedPacks: raw.installedPacks as InstalledPack[] | undefined,
      customContent,
      lastSession: (raw.lastSession ?? null) as SessionRecord | null,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Small presentational helpers                                        */
/* ------------------------------------------------------------------ */

function ExtLink({
  href,
  children,
  className = 'set-textlink',
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <ArrowUpRight size={13} aria-hidden="true" />
    </a>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function SettingsPage() {
  const { locale, isZh, L } = useUiCopy();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const online = useOnlineStatus();

  const profile = useAppStore((state) => state.profile);
  const settings = useAppStore((state) => state.settings);
  const chunks = useAppStore((state) => state.chunks);
  const errors = useAppStore((state) => state.errors);
  const sessions = useAppStore((state) => state.sessions);
  const installedPacks = useAppStore((state) => state.installedPacks);

  const updateProfile = useAppStore((state) => state.updateProfile);
  const updateSettings = useAppStore((state) => state.updateSettings);
  const setConnection = useAppStore((state) => state.setConnection);
  const setActiveProvider = useAppStore((state) => state.setActiveProvider);
  const updateSpeech = useAppStore((state) => state.updateSpeech);
  const updateDictionary = useAppStore((state) => state.updateDictionary);
  const pushToast = useAppStore((state) => state.pushToast);

  /* ---- Derived state -------------------------------------------- */

  const tabParam = searchParams.get('tab');
  const tab: TabId = tabParam && (TAB_IDS as string[]).includes(tabParam) ? (tabParam as TabId) : 'ai';

  const active = getActiveConnection({ settings });
  const provider = active.provider;
  const configured = hasAiConfig({ settings });
  const rawConnection = settings.connections[provider.id];
  const apiKey = rawConnection?.apiKey ?? '';
  const modelValue = rawConnection?.model ?? provider.defaultModel;
  const baseUrlValue = rawConnection?.baseUrl ?? provider.baseUrl;
  const hasCustomBase = Boolean(baseUrlValue.trim() && baseUrlValue.trim() !== provider.baseUrl);

  const language = getLanguage(profile.learningLanguage);
  const accent = getAccent(profile.learningLanguage, profile.accentId);
  const previewText = VOICE_PREVIEW[profile.learningLanguage] ?? VOICE_PREVIEW.en;
  const speechRate = Math.min(1.3, Math.max(0.7, settings.speech.rate || 1));
  const browserSpeech = browserSpeechAvailable();

  /* ---- Local UI state ------------------------------------------- */

  const [providerFilter, setProviderFilter] = useState<ProviderFilter>('all');
  const [showKey, setShowKey] = useState(false);
  const [showToken, setShowToken] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<TestResult>(null);
  const [gwStatus, setGwStatus] = useState<GwStatus>('checking');
  const [testPlaying, setTestPlaying] = useState(false);
  const [storage, setStorage] = useState<{ usage: number; quota: number } | null | undefined>(undefined);
  const [confirm, setConfirm] = useState<ConfirmState>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [lastExport, setLastExport] = useState<string | null>(null);

  const importInputRef = useRef<HTMLInputElement>(null);
  const configRef = useRef<HTMLElement>(null);
  const baseUrlRef = useRef<HTMLInputElement>(null);
  const testAbortRef = useRef<AbortController | null>(null);
  const playSeqRef = useRef(0);

  const filteredProviders = useMemo(
    () => (providerFilter === 'all' ? PROVIDERS : PROVIDERS.filter((item) => item.region === providerFilter)),
    [providerFilter],
  );

  /* ---- Effects --------------------------------------------------- */

  // Auto-detect a gateway whenever the URL or token changes (debounced while typing).
  useEffect(() => {
    let cancelled = false;
    setGwStatus('checking');
    const timer = window.setTimeout(() => {
      void ensureGateway(useAppStore.getState().settings).then((base) => {
        if (!cancelled) setGwStatus(base !== null ? 'found' : 'missing');
      });
    }, 380);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [settings.gatewayUrl, settings.gatewayToken]);

  // A different provider means a fresh form: hide secrets, reset the test, re-evaluate advanced state.
  useEffect(() => {
    setShowKey(false);
    setTesting(false);
    setTestResult(null);
    testAbortRef.current?.abort();
    testAbortRef.current = null;
    const rawBase = useAppStore.getState().settings.connections[provider.id]?.baseUrl;
    setShowAdvanced(Boolean(rawBase && rawBase.trim() && rawBase.trim() !== provider.baseUrl));
  }, [provider.id, provider.baseUrl]);

  // Any edit to the connection invalidates a previous test result (and cancels one in flight).
  useEffect(() => {
    testAbortRef.current?.abort();
    testAbortRef.current = null;
    setTesting(false);
    setTestResult(null);
  }, [provider.id, apiKey, modelValue, baseUrlValue]);

  // Leaving a tab stops any voice preview.
  useEffect(() => {
    playSeqRef.current += 1;
    setTestPlaying(false);
    stopSpeaking();
  }, [tab]);

  useEffect(
    () => () => {
      playSeqRef.current += 1;
      testAbortRef.current?.abort();
      stopSpeaking();
    },
    [],
  );

  // Read storage usage whenever the data tab is opened.
  useEffect(() => {
    if (tab !== 'data') return;
    let cancelled = false;
    setStorage(undefined);
    void storageEstimate().then((next) => {
      if (!cancelled) setStorage(next);
    });
    return () => {
      cancelled = true;
    };
  }, [tab]);

  /* ---- Shared handlers ------------------------------------------- */

  const selectTab = (next: TabId) => {
    const params = new URLSearchParams(searchParams);
    if (next === 'ai') params.delete('tab');
    else params.set('tab', next);
    setSearchParams(params, { replace: true });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const onTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const offset = event.key === 'ArrowRight' ? 1 : TAB_IDS.length - 1;
    const next = TAB_IDS[(index + offset) % TAB_IDS.length];
    selectTab(next);
    window.setTimeout(() => document.getElementById(`set-tab-${next}`)?.focus(), 0);
  };

  /* ---- AI tab handlers ------------------------------------------- */

  const selectProvider = (id: string) => {
    if (id !== provider.id) setActiveProvider(id);
    setShowAdvanced(false);
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1360px)').matches) {
      window.setTimeout(() => configRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 90);
    }
  };

  const focusBaseUrl = () => {
    if (provider.id !== 'custom' && !provider.local) setShowAdvanced(true);
    window.setTimeout(() => {
      configRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      baseUrlRef.current?.focus({ preventScroll: true });
    }, 50);
  };

  const keyRequired = provider.requiresKey;
  const trimmedModel = modelValue.trim();
  const trimmedBase = baseUrlValue.trim();
  const effectiveBase = trimmedBase || provider.baseUrl;
  const blockedReason = keyRequired && !apiKey.trim()
    ? L('请先填写 API Key', 'Add an API key first')
    : !trimmedModel
      ? L('请填写模型名', 'Enter a model name')
      : !effectiveBase
        ? L('请填写 Base URL', 'Enter a base URL')
        : '';
  const canTest = !blockedReason;

  const handleTest = async () => {
    if (!canTest || testing) return;
    testAbortRef.current?.abort();
    const controller = new AbortController();
    testAbortRef.current = controller;
    const testedProvider = provider.name;
    const testedModel = trimmedModel || provider.defaultModel;
    setTesting(true);
    setTestResult(null);
    const startedAt = performance.now();
    try {
      const reply = await testConnection(useAppStore.getState().settings, controller.signal);
      if (controller.signal.aborted) return;
      const ms = Math.max(1, Math.round(performance.now() - startedAt));
      setTestResult({
        ok: true,
        reply: reply.replace(/\s+/g, ' ').trim().slice(0, 80) || 'OK',
        ms,
        provider: testedProvider,
        model: testedModel,
      });
    } catch (error) {
      if (controller.signal.aborted) return;
      setTestResult({ ok: false, message: friendlyAiError(error, locale) });
    } finally {
      if (testAbortRef.current === controller) {
        testAbortRef.current = null;
        setTesting(false);
      }
    }
  };

  const handleCheckGateway = async () => {
    setGwStatus('checking');
    invalidateGateway();
    try {
      const base = await ensureGateway(useAppStore.getState().settings, true);
      setGwStatus(base !== null ? 'found' : 'missing');
    } catch {
      setGwStatus('missing');
    }
  };

  const baseUrlHint =
    provider.id === 'custom'
      ? L(
          '必填，通常以 /v1 结尾（例如 https://your-host/v1）。若启用网关，自定义域名需在服务端用 ALLOW_CUSTOM_AI_HOSTS 或 EXTRA_AI_HOSTS 放行。',
          'Required, usually ending in /v1 (e.g. https://your-host/v1). If you use the gateway, allow custom hosts server-side with ALLOW_CUSTOM_AI_HOSTS or EXTRA_AI_HOSTS.',
        )
      : provider.local
        ? L(
            `默认 ${provider.baseUrl}；仅在本地服务更换了地址或端口时修改。`,
            `Default: ${provider.baseUrl}. Change it only if your local server uses another host or port.`,
          )
        : L(
            '通常无需修改。仅在使用代理或兼容层时调整；多数地址以 /v1 结尾，留空则回退默认值。',
            'Usually no change needed — use this for proxies or compatibility layers. Most URLs end in /v1; leaving it empty falls back to the default.',
          );

  const localCallout =
    provider.id === 'ollama'
      ? L(
          '本地模型无需 Key。先启动 Ollama，并允许浏览器跨域访问（例如启动时设置 OLLAMA_ORIGINS=*）；默认地址为 http://localhost:11434/v1。',
          'Local models need no key. Start Ollama and allow browser (CORS) requests — e.g. launch with OLLAMA_ORIGINS=*. The default endpoint is http://localhost:11434/v1.',
        )
      : provider.id === 'lmstudio'
        ? L(
            '本地模型无需 Key。在 LM Studio 中启动 Local Server（默认 http://localhost:1234），开启 CORS，并填写你已加载的模型名。',
            'Local models need no key. Start Local Server in LM Studio (default http://localhost:1234), enable CORS, and enter the model you have loaded.',
          )
        : provider.id === 'custom'
          ? L(
              '任意 OpenAI 兼容接口，Base URL 必填、Key 可选（仅当你的服务需要鉴权）。如果通过网关访问自定义域名，请确认服务端已放行该主机。',
              'Any OpenAI-compatible endpoint: Base URL is required and the key is optional (only if your service needs auth). When using the gateway with a custom host, make sure the server allows it.',
            )
          : null;

  /* ---- Voice tab handlers ---------------------------------------- */

  const voiceHint = (option: SpeechOption): string => {
    if (option.id === 'browser') {
      return browserSpeech
        ? L('此浏览器支持 · 已安装语音包时可离线朗读', 'Supported here · offline with installed voices')
        : L('此浏览器不支持 Web Speech，朗读可能无声', 'Web Speech is unavailable here — playback may be silent');
    }
    if (gwStatus === 'found') return L('网关在线 · 可直接使用', 'Gateway online · ready');
    if (gwStatus === 'missing') return L('未检测到网关 · 将回退到浏览器语音', 'No gateway · falls back to browser speech');
    return L('正在检测网关…', 'Checking gateway…');
  };

  const selectVoice = (id: VoiceId) => {
    if (settings.speech.provider === id) return;
    playSeqRef.current += 1;
    setTestPlaying(false);
    stopSpeaking();
    updateSpeech({ provider: id });
  };

  const handleTestVoice = async () => {
    if (testPlaying) {
      playSeqRef.current += 1;
      setTestPlaying(false);
      stopSpeaking();
      return;
    }
    const seq = ++playSeqRef.current;
    setTestPlaying(true);
    try {
      await speakText(previewText, {
        accent,
        settings: useAppStore.getState().settings,
      });
    } finally {
      if (playSeqRef.current === seq) setTestPlaying(false);
    }
  };

  const previewHint = testPlaying
    ? L('正在播放…', 'Playing…')
    : settings.speech.provider === 'browser'
      ? L('使用浏览器语音朗读。', 'Read with the browser voice.')
      : gwStatus === 'found'
        ? L('通过网关合成语音；失败时回退到浏览器语音。', 'Synthesised via the gateway; falls back to browser speech on failure.')
        : L('未检测到网关，将回退到浏览器语音。', 'No gateway detected — falls back to browser speech.');

  const toggleDictSource = (id: DictSource, enabled: boolean) => {
    const current = useAppStore.getState().settings.dictionary.sources;
    const selected = new Set(current);
    if (enabled) selected.add(id);
    else selected.delete(id);
    selected.add('local');
    const order: Array<DictionarySettings['sources'][number]> = ['local', 'dictionaryapi', 'wiktionary', 'oxford'];
    updateDictionary({ sources: order.filter((source) => selected.has(source)) });
  };

  /* ---- Learning tab handlers ------------------------------------- */

  const changeLanguage = (code: LanguageCode) => {
    if (code === profile.learningLanguage) return;
    const hadConversation = useAppStore.getState().conversation.messages.length > 0;
    updateProfile({ learningLanguage: code });
    pushToast(
      hadConversation
        ? L('已切换学习语言；当前对话已重置，语块与错题保留。', 'Language switched. The current conversation was reset; chunks and errors are kept.')
        : L('已切换学习语言，口音已重置为默认。', 'Learning language switched. Accent reset to default.'),
      'info',
    );
  };

  const commitName = () => {
    const trimmed = profile.name.trim();
    if (!trimmed) {
      updateProfile({ name: isZh ? '学习者' : 'Learner' });
    } else if (trimmed !== profile.name) {
      updateProfile({ name: trimmed });
    }
  };

  /* ---- Data tab handlers ----------------------------------------- */

  const handleExport = () => {
    try {
      const now = new Date();
      const state = useAppStore.getState();
      downloadJson(
        {
          version: 1,
          exportedAt: now.toISOString(),
          profile: state.profile,
          settings: redactSettings(state.settings),
          progress: state.progress,
          chunks: state.chunks,
          errors: state.errors,
          sessions: state.sessions,
          installedPacks: state.installedPacks,
          customContent: state.customContent,
          lastSession: state.lastSession,
        },
        backupFilename(now),
      );
      setLastExport(
        now.toLocaleString(isZh ? 'zh-CN' : 'en-US', {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        }),
      );
      pushToast(
        L('备份已导出 · 不含 API Key 与离线音频。', 'Backup exported · no API keys or offline audio included.'),
        'success',
      );
    } catch {
      pushToast(L('导出失败，请检查浏览器是否允许下载文件。', 'Export failed. Check that this browser allows downloads.'), 'error');
    }
  };

  const openImportPicker = () => {
    setImportError(null);
    importInputRef.current?.click();
  };

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setImportError(null);
    if (file.size > 12 * 1024 * 1024) {
      setImportError(
        L('文件太大（上限 12 MB）。请确认选择的是 LingoLoom 导出的 JSON 备份。', 'This file is too large (12 MB max). Choose a JSON backup exported by LingoLoom.'),
      );
      return;
    }
    let raw: unknown;
    try {
      raw = JSON.parse(await file.text());
    } catch {
      setImportError(L('无法解析这个文件：它不是有效的 JSON。', 'Could not parse this file: it is not valid JSON.'));
      return;
    }
    const parsed = parseBackup(raw, locale);
    if (!parsed.ok) {
      setImportError(parsed.error);
      return;
    }
    setConfirm({ kind: 'import', fileName: file.name, backup: parsed.backup });
  };

  const handleImportConfirm = () => {
    if (!confirm || confirm.kind !== 'import') return;
    const { backup } = confirm;
    const state = useAppStore.getState();
    const importedSettings = mergeImportedSettings(backup.settings, state.settings);
    const payload: Parameters<typeof state.importState>[0] = {
      profile: backup.profile,
      progress: backup.progress,
      chunks: backup.chunks,
      errors: backup.errors,
      sessions: backup.sessions,
      lastSession: backup.lastSession ?? null,
    };
    if (importedSettings) payload.settings = importedSettings;
    if (backup.installedPacks !== undefined) payload.installedPacks = backup.installedPacks;
    if (backup.customContent !== undefined) payload.customContent = backup.customContent;
    state.importState(payload);
    state.clearConversation();
    setConfirm(null);
    setImportError(null);

    const next = useAppStore.getState();
    if (hasAiConfig(next)) {
      pushToast(L('备份已导入，学习档案已恢复。', 'Backup imported — your archive is restored.'), 'success');
    } else {
      pushToast(
        L('备份已导入。API Key 未随备份导入，请到「AI 模型」重新填写。', 'Backup imported. API keys aren’t included in backups — re-enter yours under AI models.'),
        'info',
      );
    }
    navigate('/');
  };

  const handleResetDemo = () => {
    useAppStore.getState().resetDemo();
    setConfirm(null);
    pushToast(L('已恢复示例档案。', 'Demo profile restored.'), 'success');
    navigate('/');
  };

  const handleResetBlank = () => {
    const current = useAppStore.getState().profile;
    useAppStore.getState().resetBlank({
      name: current.name === 'Mia' ? 'Learner' : current.name,
      uiLocale: current.uiLocale,
      learningLanguage: current.learningLanguage,
      accentId: current.accentId,
      level: current.level,
      dailyGoalMin: current.dailyGoalMin,
      theme: current.theme,
    });
    setConfirm(null);
    pushToast(L('已重置为空白档案，从第一句话开始。', 'Fresh start — your blank profile is ready.'), 'success');
    navigate('/');
  };

  /* ---- Render helpers -------------------------------------------- */

  const installedPackBytes = installedPacks.reduce((total, pack) => total + (pack.sizeBytes || 0), 0);
  const storagePct = storage && storage.quota > 0 ? Math.min(100, (storage.usage / storage.quota) * 100) : 0;
  let localArchiveBytes = 0;
  try {
    localArchiveBytes = (window.localStorage.getItem(STORAGE_KEY)?.length ?? 0) * 2;
  } catch {
    localArchiveBytes = 0;
  }
  return (
    <div className="set-page">
      {/* ---------------------------------------------------------- */}
      {/* Editorial header                                           */}
      {/* ---------------------------------------------------------- */}
      <header className="set-hero">
        <div className="set-hero__copy">
          <div className="eyebrow set-hero__eyebrow">
            <Settings2 size={13} aria-hidden="true" />
            SETTINGS &amp; KEYS · 设置
          </div>
          <h1 className={`set-hero__title display ${isZh ? 'set-hero__title--zh' : ''}`}>
            {isZh ? (
              <>
                把 LingoLoom，
                <br />
                <em>调成你的样子。</em>
              </>
            ) : (
              <>
                Make it <em>yours.</em>
              </>
            )}
          </h1>
          <p className="set-hero__sub">
            {L(
              '数据、学习记录与 API Key 都只保存在这台设备的浏览器里。没有账号，没有云端同步 —— 这里的一切，由你掌控。',
              'Your data, learning history and API keys live in this browser only. No account, no cloud sync — this corner of LingoLoom is yours to tune.',
            )}
          </p>
          <div className="set-hero__chips">
            <span>
              <Lock size={13} aria-hidden="true" />
              {L('密钥只存本机', 'Keys stay local')}
            </span>
            <span>
              <ShieldCheck size={13} aria-hidden="true" />
              {L('无账号 · 不追踪', 'No account · no tracking')}
            </span>
            <span>
              <Check size={13} aria-hidden="true" />
              {L('自动保存', 'Auto-saved')}
            </span>
          </div>
        </div>

        <aside className="set-pass" aria-label={L('档案与当前状态', 'Profile and current status')}>
          <div className="set-pass__top">
            <Avatar name={profile.name || 'Learner'} size="lg" tone="gold" />
            <div className="set-pass__who">
              <span className="set-pass__label">{L('当前档案 · CURRENT PROFILE', 'CURRENT PROFILE')}</span>
              <strong>{profile.name || 'Learner'}</strong>
              <span className="set-pass__meta">
                {language.name[locale]} · {accent.label[locale]} · {profile.level}
              </span>
            </div>
            {profile.isDemo ? <span className="set-pass__demo">{L('示例', 'DEMO')}</span> : null}
          </div>
          <div className="set-pass__rule" />
          <div className="set-pass__rows">
            <div>
              <span>{L('AI 引擎', 'AI engine')}</span>
              <strong className={configured ? 'set-pass__ok' : 'set-pass__off'}>
                <span className="dot" aria-hidden="true" />
                {configured ? `${provider.name} · ${active.model}` : L('离线剧本', 'Offline scripts')}
              </strong>
            </div>
            <div>
              <span>{L('每日节奏', 'Daily rhythm')}</span>
              <strong>
                {profile.dailyGoalMin} {L('分钟', 'min')}
              </strong>
            </div>
          </div>
          <div className="set-pass__foot">
            <span className="set-pass__pulse" aria-hidden="true" />
            {L('本机自动保存', 'Saved on this device')}
          </div>
        </aside>
      </header>

      {/* ---------------------------------------------------------- */}
      {/* Sticky tabs                                                */}
      {/* ---------------------------------------------------------- */}
      <div className="set-tabs-wrap">
        <div className="set-tabs" role="tablist" aria-label={L('设置分区', 'Settings sections')}>
          {TAB_SPECS.map((spec, index) => {
            const activeTab = spec.id === tab;
            const Icon = spec.icon;
            return (
              <button
                key={spec.id}
                id={`set-tab-${spec.id}`}
                type="button"
                role="tab"
                aria-selected={activeTab}
                aria-controls={`set-panel-${spec.id}`}
                tabIndex={activeTab ? 0 : -1}
                className={`set-tab ${activeTab ? 'set-tab--active' : ''}`}
                onClick={() => selectTab(spec.id)}
                onKeyDown={(event) => onTabKeyDown(event, index)}
              >
                <span className="set-tab__num" aria-hidden="true">
                  {pad2(index + 1)}
                </span>
                <Icon size={16} aria-hidden="true" />
                <span>{L(spec.zh, spec.en)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* ========================================================== */}
      {/* TAB 1 — AI MODELS                                          */}
      {/* ========================================================== */}
      {tab === 'ai' ? (
        <div
          key="ai"
          id="set-panel-ai"
          role="tabpanel"
          aria-labelledby="set-tab-ai"
          className="set-panel"
        >
          <div className="set-lead">
            <div>
              <div className="eyebrow">{L('01 · AI MODELS', '01 · AI MODELS')}</div>
              <h2>{L('先选一个合拍的 AI 教练。', 'Pick a mind to think with.')}</h2>
              <p>
                {L(
                  '16 家供应商，自带 Key，随用随换；也可以不配置任何模型，先用离线剧本练习。',
                  'Sixteen providers, bring your own key, switch whenever you like — or skip models entirely and practise with offline scripts.',
                )}
              </p>
            </div>
          </div>

          {/* Status banner */}
          <section
            className={`set-status ${configured ? 'set-status--ok' : 'set-status--warn'}`}
            aria-label={L('AI 配置状态', 'AI configuration status')}
            role="status"
          >
            <span className="set-status__icon" aria-hidden="true">
              {configured ? <CheckCircle2 size={22} /> : <Sparkles size={22} />}
            </span>
            <div className="set-status__copy">
              <div className="set-status__title">
                {configured
                  ? L(`已连接 · ${provider.name} · ${active.model}`, `Connected · ${provider.name} · ${active.model}`)
                  : L('尚未配置 AI · 离线剧本仍可使用', 'No AI configured yet · offline scripts are ready')}
              </div>
              <p>
                {configured
                  ? L(
                      '配置已就绪，AI 教练会使用这个模型；可随时在右侧测试连接，确认 Key 与网络正常。',
                      'Your setup is ready and the coach will use this model. Test the connection in the panel anytime to confirm key and network.',
                    )
                  : L(
                      '填入 API Key（本地模型无需 Key）即可解锁自由对话与自动纠错。不配置也能使用内容库、复习与离线剧本。',
                      'Add an API key (not needed for local models) to unlock free conversation and auto-coaching. Libraries, review and offline scripts work without it.',
                    )}
              </p>
            </div>
            <div className="set-status__actions">
              {configured ? (
                <>
                  <Link to="/talk" className="btn btn--primary btn--sm">
                    <MessageCircle size={15} aria-hidden="true" />
                    {L('去对话', 'Open Talk')}
                    <ArrowRight size={14} aria-hidden="true" />
                  </Link>
                  {provider.keyUrl ? (
                    <ExtLink href={provider.keyUrl} className="btn btn--secondary btn--sm">
                      {L('管理 Key', 'Manage key')}
                    </ExtLink>
                  ) : null}
                </>
              ) : (
                <>
                  {provider.keyUrl ? (
                    <ExtLink href={provider.keyUrl} className="btn btn--primary btn--sm">
                      <KeyRound size={14} aria-hidden="true" />
                      {L('获取 API Key', 'Get an API key')}
                    </ExtLink>
                  ) : (
                    <button type="button" className="btn btn--primary btn--sm" onClick={focusBaseUrl}>
                      <KeyRound size={14} aria-hidden="true" />
                      {L('填写接口地址', 'Add an endpoint')}
                    </button>
                  )}
                  <Link to="/talk" className="btn btn--secondary btn--sm">
                    <MessageCircle size={14} aria-hidden="true" />
                    {L('先试离线剧本', 'Try an offline script')}
                  </Link>
                </>
              )}
            </div>
          </section>

          <div className="set-ai-grid">
            {/* Provider gallery */}
            <aside className="set-providers" aria-label={L('模型供应商', 'AI providers')}>
              <div className="set-providers__head">
                <div>
                  <h3>{L('模型供应商', 'Providers')}</h3>
                  <p>{L('点选卡片即设为当前使用，并在右侧配置。', 'Pick a card to make it active, then configure it on the right.')}</p>
                </div>
                <span className="set-count" aria-label={L(`显示 ${filteredProviders.length} 家，共 ${PROVIDERS.length} 家`, `Showing ${filteredProviders.length} of ${PROVIDERS.length}`)}>
                  {filteredProviders.length} / {PROVIDERS.length}
                </span>
              </div>

              <div className="set-filters" role="group" aria-label={L('筛选供应商', 'Filter providers')}>
                {PROVIDER_FILTERS.map((filter) => {
                  const count =
                    filter.id === 'all'
                      ? PROVIDERS.length
                      : PROVIDERS.filter((item) => item.region === filter.id).length;
                  return (
                    <button
                      key={filter.id}
                      type="button"
                      className={`chip chip--sm set-filter ${providerFilter === filter.id ? 'chip--active' : ''}`}
                      aria-pressed={providerFilter === filter.id}
                      onClick={() => setProviderFilter(filter.id)}
                    >
                      {L(filter.zh, filter.en)}
                      <span className="set-filter__count">{count}</span>
                    </button>
                  );
                })}
              </div>

              <div className="set-prov-grid">
                {filteredProviders.map((item) => {
                  const isActive = item.id === settings.activeProviderId;
                  const hasSavedKey = Boolean(settings.connections[item.id]?.apiKey?.trim());
                  const regionLabel =
                    item.id === 'custom'
                      ? { zh: '自定义', en: 'Custom' }
                      : REGION_LABELS[item.region];
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`set-prov ${isActive ? 'set-prov--active' : ''}`}
                      aria-pressed={isActive}
                      onClick={() => selectProvider(item.id)}
                      style={{ '--set-hue': item.hue } as CSSProperties}
                    >
                      <span className="set-prov__top">
                        <span className="set-prov__mark" aria-hidden="true">
                          {item.mark}
                        </span>
                        <span className="set-prov__title">
                          <span className="set-prov__name">{item.name}</span>
                          <span className={`set-prov__region set-prov__region--${item.region}`}>
                            {L(regionLabel.zh, regionLabel.en)}
                          </span>
                        </span>
                        {isActive ? (
                          <span className="set-prov__check" aria-hidden="true">
                            <Check size={12} />
                          </span>
                        ) : null}
                      </span>
                      <span className="set-prov__tag">{localized(item.tagline, locale)}</span>
                      <span className="set-prov__foot">
                        {isActive ? (
                          <span className="set-prov__inuse">
                            <span className="dot" aria-hidden="true" />
                            {L('当前使用', 'In use')}
                          </span>
                        ) : (
                          <span className="set-prov__hint">
                            {hasSavedKey
                              ? L('已保存 Key', 'Key saved')
                              : item.local
                                ? L('无需 Key', 'No key needed')
                                : L('点击配置', 'Click to configure')}
                          </span>
                        )}
                        {item.local ? (
                          <span className="set-prov__local">
                            <HardDrive size={11} aria-hidden="true" />
                            {L('本地', 'Local')}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}
              </div>

              <p className="set-inline-note set-providers__note">
                <Info size={13} aria-hidden="true" />
                {L(
                  '切换供应商不会删除其他供应商已保存的 Key；「本地」筛选包含 Ollama、LM Studio 与自定义接口。',
                  'Switching providers keeps every other saved key. The “Local” filter includes Ollama, LM Studio and custom endpoints.',
                )}
              </p>
            </aside>

            {/* Config + coach */}
            <div className="set-ai-side">
              <section
                className="set-card set-config"
                ref={configRef}
                aria-label={L('配置当前供应商', 'Configure the active provider')}
                style={{ '--set-hue': provider.hue } as CSSProperties}
              >
                <div className="set-config__head">
                  <div className="set-config__title">
                    <span className="set-prov__mark set-prov__mark--lg" aria-hidden="true">
                      {provider.mark}
                    </span>
                    <div>
                      <div className="eyebrow">{L('正在配置 · CONFIGURING', 'CONFIGURING')}</div>
                      <h3>
                        {provider.name}
                        <span className="badge badge--green set-config__active">
                          <span className="dot" aria-hidden="true" />
                          {L('当前使用', 'Active')}
                        </span>
                      </h3>
                      <p>{localized(provider.tagline, locale)}</p>
                    </div>
                  </div>
                  <div className="set-config__links">
                    {provider.keyUrl ? (
                      <ExtLink href={provider.keyUrl}>{L('获取 Key', 'Get a key')}</ExtLink>
                    ) : null}
                    <ExtLink href={provider.docsUrl}>{L('接入文档', 'Docs')}</ExtLink>
                  </div>
                </div>

                <div className="set-form">
                  {/* API key */}
                  <div className="set-field">
                    <label className="field__label" htmlFor="set-api-key">
                      <span>
                        {L('API Key', 'API key')}
                        {!keyRequired ? <span className="set-optional">{L('可选', 'optional')}</span> : null}
                      </span>
                      {provider.keyUrl ? (
                        <ExtLink href={provider.keyUrl} className="set-field__link">
                          {L('获取 API Key', 'Get API key')}
                        </ExtLink>
                      ) : null}
                    </label>
                    <div className="input-group">
                      <span className="input-group__icon" aria-hidden="true">
                        <KeyRound size={16} />
                      </span>
                      <input
                        id="set-api-key"
                        className="input set-input set-input--action"
                        type={showKey ? 'text' : 'password'}
                        value={apiKey}
                        onChange={(event) => setConnection(provider.id, { apiKey: event.target.value })}
                        placeholder={
                          keyRequired
                            ? provider.id === 'custom'
                              ? L('可选 · 取决于你的服务', 'Optional · depends on your service')
                              : 'sk-…'
                            : L('本地模型无需 Key', 'Not needed for local models')
                        }
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        aria-describedby="set-key-hint"
                      />
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm input-group__action"
                        onClick={() => setShowKey((value) => !value)}
                        aria-label={showKey ? L('隐藏 API Key', 'Hide API key') : L('显示 API Key', 'Show API key')}
                        aria-pressed={showKey}
                        title={showKey ? L('隐藏 API Key', 'Hide API key') : L('显示 API Key', 'Show API key')}
                      >
                        {showKey ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                      </button>
                    </div>
                    <p className="field__hint" id="set-key-hint">
                      {keyRequired
                        ? L(
                            '仅保存在本机 localStorage；请求经浏览器直连或你的网关，LingoLoom 不收集、不记录。',
                            'Stored only in this browser’s localStorage. Requests go directly to the provider or through your gateway — LingoLoom never collects or logs it.',
                          )
                        : provider.id === 'custom'
                          ? L(
                              'Key 可选：仅当你的接口需要鉴权时填写，同样只保存在本机。',
                              'Optional: fill this only if your endpoint requires auth. It stays on this device too.',
                            )
                          : L(
                              '本地模型无需 Key；请先启动本地服务并允许浏览器跨域访问。',
                              'Local models need no key. Start the server first and allow browser (CORS) requests.',
                            )}
                    </p>
                  </div>

                  {localCallout ? (
                    <div className="set-callout">
                      <span className="set-callout__icon" aria-hidden="true">
                        <Server size={15} />
                      </span>
                      <p>{localCallout}</p>
                    </div>
                  ) : null}

                  {/* Model */}
                  <div className="set-field">
                    <label className="field__label" htmlFor="set-model">
                      <span>
                        {L('模型', 'Model')}
                        {provider.defaultModel ? (
                          <span className="set-optional">
                            {L('默认', 'default')}: {provider.defaultModel}
                          </span>
                        ) : null}
                      </span>
                      {provider.defaultModel && modelValue !== provider.defaultModel ? (
                        <button
                          type="button"
                          className="set-field__link"
                          onClick={() => setConnection(provider.id, { model: provider.defaultModel })}
                        >
                          {L('用默认模型', 'Use default')}
                        </button>
                      ) : null}
                    </label>
                    <input
                      id="set-model"
                      className="input set-input--mono"
                      list={`set-models-${provider.id}`}
                      value={modelValue}
                      onChange={(event) => setConnection(provider.id, { model: event.target.value })}
                      onBlur={() => {
                        const trimmed = modelValue.trim();
                        if (!trimmed && provider.defaultModel) {
                          setConnection(provider.id, { model: provider.defaultModel });
                        } else if (trimmed !== modelValue) {
                          setConnection(provider.id, { model: trimmed });
                        }
                      }}
                      placeholder={provider.defaultModel || 'gpt-4o-mini'}
                      autoComplete="off"
                      autoCorrect="off"
                      autoCapitalize="off"
                      spellCheck={false}
                    />
                    <datalist id={`set-models-${provider.id}`}>
                      {provider.models.map((model) => (
                        <option key={model} value={model} />
                      ))}
                    </datalist>
                    {provider.models.length ? (
                      <div className="set-suggestions" role="group" aria-label={L('常用模型', 'Suggested models')}>
                        {provider.models.map((model) => (
                          <button
                            key={model}
                            type="button"
                            className={`chip chip--sm set-suggestion ${modelValue === model ? 'chip--active' : ''}`}
                            aria-pressed={modelValue === model}
                            onClick={() => setConnection(provider.id, { model })}
                          >
                            {model}
                          </button>
                        ))}
                      </div>
                    ) : (
                      <p className="field__hint">
                        {L(
                          '填写你的服务所支持的模型名，例如 gpt-4o-mini；可自由输入自定义模型。',
                          'Enter any model name your endpoint serves, e.g. gpt-4o-mini — custom names are welcome.',
                        )}
                      </p>
                    )}
                  </div>

                  {/* Base URL — always for custom & local; behind Advanced for keyed providers */}
                  {provider.id === 'custom' || provider.local || showAdvanced ? (
                    <div className="set-field">
                      <label className="field__label" htmlFor="set-base-url">
                        <span>
                          {L('Base URL', 'Base URL')}
                          {provider.id === 'custom' ? (
                            <span className="set-required">{L('必填', 'required')}</span>
                          ) : (
                            <span className="set-optional">{L('高级', 'advanced')}</span>
                          )}
                        </span>
                        {provider.id !== 'custom' && baseUrlValue !== provider.baseUrl ? (
                          <button
                            type="button"
                            className="set-field__link"
                            onClick={() => setConnection(provider.id, { baseUrl: provider.baseUrl })}
                          >
                            {L('恢复默认', 'Reset to default')}
                          </button>
                        ) : null}
                      </label>
                      <input
                        id="set-base-url"
                        ref={baseUrlRef}
                        className="input set-input--mono"
                        value={baseUrlValue}
                        onChange={(event) => setConnection(provider.id, { baseUrl: event.target.value })}
                        onBlur={() => {
                          const trimmed = baseUrlValue.trim();
                          if (provider.id === 'custom') {
                            if (trimmed !== baseUrlValue) setConnection(provider.id, { baseUrl: trimmed });
                          } else if (!trimmed && provider.baseUrl) {
                            setConnection(provider.id, { baseUrl: provider.baseUrl });
                          } else if (trimmed !== baseUrlValue) {
                            setConnection(provider.id, { baseUrl: trimmed });
                          }
                        }}
                        placeholder={provider.baseUrl || 'https://your-host/v1'}
                        autoComplete="off"
                        autoCorrect="off"
                        autoCapitalize="off"
                        spellCheck={false}
                        inputMode="url"
                      />
                      <p className="field__hint">{baseUrlHint}</p>
                    </div>
                  ) : (
                    <>
                      <button
                        type="button"
                        className={`set-adv ${showAdvanced ? 'set-adv--open' : ''}`}
                        aria-expanded={showAdvanced}
                        aria-controls={showAdvanced ? 'set-base-url' : undefined}
                        onClick={() => setShowAdvanced((value) => !value)}
                      >
                        <SlidersHorizontal size={13} aria-hidden="true" />
                        {L('高级设置 · 自定义 Base URL', 'Advanced · custom base URL')}
                        {hasCustomBase ? <span className="set-adv__dot" aria-hidden="true" /> : null}
                        <ChevronDown size={14} className="set-adv__chev" aria-hidden="true" />
                      </button>
                      {hasCustomBase && !showAdvanced ? (
                        <p className="set-adv__note">
                          {L('当前使用自定义地址：', 'Using a custom endpoint: ')}
                          <code>{baseUrlValue.trim()}</code>
                        </p>
                      ) : null}
                    </>
                  )}

                  <div className="set-config__saved">
                    <Check size={12} aria-hidden="true" />
                    {L('已自动保存到本机', 'Auto-saved on this device')}
                    <span className="set-config__saved-sep" aria-hidden="true">
                      ·
                    </span>
                    {L('输入即生效，无需点击保存', 'Changes apply as you type')}
                  </div>

                  <div className="set-test">
                    <button
                      type="button"
                      className="btn btn--primary set-test__btn"
                      onClick={() => void handleTest()}
                      disabled={!canTest || testing}
                      title={blockedReason || undefined}
                    >
                      {testing ? <Spinner /> : <PlugZap size={16} aria-hidden="true" />}
                      {testing ? L('正在测试连接…', 'Testing connection…') : L('测试连接', 'Test connection')}
                    </button>
                    <span className="set-test__hint">
                      {testing
                        ? L('正在向模型发送一条简短的 OK 请求…', 'Sending a tiny “OK” request to the model…')
                        : blockedReason || L('发送一条简短的“OK”请求，验证 Key、模型与网络。', 'Sends a tiny “OK” request to verify key, model and network.')}
                    </span>
                  </div>

                  {testResult ? (
                    <div
                      className={`set-result ${testResult.ok ? 'set-result--ok' : 'set-result--error'}`}
                      role={testResult.ok ? 'status' : 'alert'}
                    >
                      {testResult.ok ? (
                        <CheckCircle2 size={19} aria-hidden="true" />
                      ) : (
                        <AlertCircle size={19} aria-hidden="true" />
                      )}
                      <div className="set-result__copy">
                        {testResult.ok ? (
                          <>
                            <strong>
                              {L('连接成功 · 模型回复：', 'Connected · model replied: ')}
                              {testResult.reply}
                            </strong>
                            <span>
                              {L('延迟约', 'Latency ~')} {testResult.ms} ms · {testResult.provider} / {testResult.model}
                            </span>
                          </>
                        ) : (
                          <>
                            <strong>{L('连接失败', 'Connection failed')}</strong>
                            <span>{testResult.message}</span>
                          </>
                        )}
                      </div>
                    </div>
                  ) : null}

                  <p className="set-config__fineprint">
                    <ShieldCheck size={13} aria-hidden="true" />
                    {L(
                      '测试只会发送一条 “OK” 提示；不会保存回复，也不会把 Key 发往所选供应商（或你的网关）以外的任何地方。',
                      'The test sends one “OK” prompt only. Nothing is saved, and your key goes nowhere except the selected provider (or your gateway).',
                    )}
                  </p>
                </div>
              </section>

              {/* AI coach behaviour */}
              <section className="set-card set-coach" aria-labelledby="set-coach-title">
                <div className="set-card__head">
                  <div className="set-card__title">
                    <span className="set-icon" aria-hidden="true">
                      <Sparkles size={16} />
                    </span>
                    <div>
                      <h3 id="set-coach-title">{L('AI 教练行为', 'AI coach behaviour')}</h3>
                      <p>{L('决定 AI 如何纠错、翻译与收集语块。', 'How the coach corrects, translates and collects chunks.')}</p>
                    </div>
                  </div>
                </div>
                <div className="set-rows">
                  <div className="set-row">
                    <div className="set-row__copy">
                      <strong>{L('每轮自动分析', 'Auto-coach every turn')}</strong>
                      <p>
                        {L(
                          '回复后自动检查语法、用词与更地道的说法，并把新语块收进语块本。',
                          'After each reply, check grammar, wording and more natural phrasing, then save new chunks to your notebook.',
                        )}
                      </p>
                    </div>
                    <Toggle
                      checked={settings.autoCoach}
                      onChange={(next) => updateSettings({ autoCoach: next })}
                      label={L('每轮自动分析', 'Auto-coach every turn')}
                    />
                  </div>
                  <div className="set-row">
                    <div className="set-row__copy">
                      <strong>{L('自动翻译回复', 'Auto-translate replies')}</strong>
                      <p>
                        {L(
                          '在每条 AI 回复下附一句母语翻译，方便快速确认意思。',
                          'Show a native-language translation beneath each AI reply for a quick confidence check.',
                        )}
                      </p>
                    </div>
                    <Toggle
                      checked={settings.autoTranslateReplies}
                      onChange={(next) => updateSettings({ autoTranslateReplies: next })}
                      label={L('自动翻译回复', 'Auto-translate replies')}
                    />
                  </div>
                  <div className="set-row set-row--stack">
                    <div className="set-row__copy">
                      <strong>{L('纠错风格', 'Correction style')}</strong>
                      <p>
                        {L(
                          '温和：先肯定，再轻声指出；直接：逐条指出并给出改写。',
                          'Gentle: affirm first, then nudge. Direct: flag each issue and give the rewrite.',
                        )}
                      </p>
                    </div>
                    <div className="segmented" role="group" aria-label={L('纠错风格', 'Correction style')}>
                      <button
                        type="button"
                        className={`segmented__btn ${settings.correctionStyle === 'gentle' ? 'segmented__btn--active' : ''}`}
                        aria-pressed={settings.correctionStyle === 'gentle'}
                        onClick={() => updateSettings({ correctionStyle: 'gentle' })}
                      >
                        {L('温和', 'Gentle')}
                      </button>
                      <button
                        type="button"
                        className={`segmented__btn ${settings.correctionStyle === 'direct' ? 'segmented__btn--active' : ''}`}
                        aria-pressed={settings.correctionStyle === 'direct'}
                        onClick={() => updateSettings({ correctionStyle: 'direct' })}
                      >
                        {L('直接', 'Direct')}
                      </button>
                    </div>
                  </div>
                </div>
              </section>
            </div>
          </div>

          {/* Gateway */}
          <section className="set-card set-gateway" aria-labelledby="set-gateway-title">
            <div className="set-card__head">
              <div className="set-card__title">
                <span className="set-icon" aria-hidden="true">
                  <Network size={16} />
                </span>
                <div>
                  <h3 id="set-gateway-title">{L('可选网关', 'Optional gateway')}</h3>
                  <p>{L('给浏览器直连加一条稳妥的备用通道。', 'A sturdier route when browser-direct requests are blocked.')}</p>
                </div>
              </div>
              <span
                className={`set-gw-pill ${
                  gwStatus === 'found' ? 'set-gw-pill--ok' : gwStatus === 'missing' ? 'set-gw-pill--off' : 'set-gw-pill--checking'
                }`}
              >
                {gwStatus === 'found' ? (
                  <>
                    <Wifi size={13} aria-hidden="true" />
                    {L('网关在线', 'Gateway online')}
                  </>
                ) : gwStatus === 'missing' ? (
                  <>
                    <WifiOff size={13} aria-hidden="true" />
                    {L('浏览器直连', 'Direct mode')}
                  </>
                ) : (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    {L('检测中…', 'Checking…')}
                  </>
                )}
              </span>
            </div>

            <p className="set-gateway__desc">
              {L(
                'LingoLoom 是本地优先的静态应用：不填网关时，请求会从浏览器直接发往所选供应商，部分供应商可能被 CORS 拦截。自建网关（Node 服务）可代转 AI 对话、TTS 与在线词典，同源部署时会自动检测，无需填写。',
                'LingoLoom is a local-first static app. Without a gateway, requests go straight from your browser to the chosen provider, and some providers block that with CORS. A self-hosted gateway (Node service) can relay AI chat, TTS and online dictionaries. Same-origin deployments are detected automatically — leave the URL empty.',
              )}
            </p>
            {provider.id === 'antdigital' ? (
              <p className="set-gateway__desc" role="note">
                {L(
                  '注意：蚂蚁数科 DTMaaS 当前不返回 CORS 头。在 GitHub Pages 上直连会被浏览器拦截；请使用自建网关（本地 pnpm start / Docker），或填写已部署的网关地址。该主机已在网关内置白名单中。',
                  'Note: Ant Digital DTMaaS does not currently send CORS headers. Direct calls from GitHub Pages will be blocked by the browser. Use a self-hosted gateway (local pnpm start / Docker) or enter a deployed gateway URL. The host is already in the gateway allowlist.',
                )}
              </p>
            ) : null}

            <div className="set-gateway__form">
              <div className="set-field">
                <label className="field__label" htmlFor="set-gw-url">
                  <span>
                    {L('网关地址', 'Gateway URL')}
                    <span className="set-optional">{L('可选', 'optional')}</span>
                  </span>
                </label>
                <input
                  id="set-gw-url"
                  className="input set-input--mono"
                  value={settings.gatewayUrl}
                  onChange={(event) => updateSettings({ gatewayUrl: event.target.value })}
                  onBlur={() => {
                    const trimmed = settings.gatewayUrl.trim();
                    if (trimmed !== settings.gatewayUrl) updateSettings({ gatewayUrl: trimmed });
                  }}
                  placeholder="https://your-lingo.example.com"
                  autoComplete="off"
                  autoCorrect="off"
                  autoCapitalize="off"
                  spellCheck={false}
                  inputMode="url"
                />
                <p className="field__hint">
                  {L(
                    '留空 = 自动检测同源 /api/health；自建网关请填其完整地址（不含 /api）。',
                    'Empty = auto-detect same-origin /api/health. For a self-hosted gateway, enter its base URL (without /api).',
                  )}
                </p>
              </div>
              <div className="set-field">
                <label className="field__label" htmlFor="set-gw-token">
                  <span>
                    {L('网关令牌', 'Gateway token')}
                    <span className="set-optional">{L('可选', 'optional')}</span>
                  </span>
                </label>
                <div className="input-group">
                  <span className="input-group__icon" aria-hidden="true">
                    <Lock size={15} />
                  </span>
                  <input
                    id="set-gw-token"
                    className="input set-input--action"
                    type={showToken ? 'text' : 'password'}
                    value={settings.gatewayToken}
                    onChange={(event) => updateSettings({ gatewayToken: event.target.value })}
                    placeholder={L('若服务端设置了 GATEWAY_TOKEN', 'If the server sets GATEWAY_TOKEN')}
                    autoComplete="off"
                    autoCorrect="off"
                    autoCapitalize="off"
                    spellCheck={false}
                  />
                  <button
                    type="button"
                    className="icon-btn icon-btn--sm input-group__action"
                    onClick={() => setShowToken((value) => !value)}
                    aria-label={showToken ? L('隐藏网关令牌', 'Hide gateway token') : L('显示网关令牌', 'Show gateway token')}
                    aria-pressed={showToken}
                  >
                    {showToken ? <EyeOff size={16} aria-hidden="true" /> : <Eye size={16} aria-hidden="true" />}
                  </button>
                </div>
                <p className="field__hint">
                  {L(
                    '仅在网关启用令牌校验时填写；与服务器环境变量 GATEWAY_TOKEN 保持一致。',
                    'Only needed when the gateway enforces a token; match the server’s GATEWAY_TOKEN.',
                  )}
                </p>
              </div>
            </div>

            <div className="set-gateway__actions">
              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => void handleCheckGateway()}
                disabled={gwStatus === 'checking'}
              >
                {gwStatus === 'checking' ? <Spinner /> : <RefreshCw size={14} aria-hidden="true" />}
                {gwStatus === 'checking' ? L('检测中…', 'Checking…') : L('检测网关', 'Check gateway')}
              </button>
              <span className="set-gateway__result" role="status" aria-live="polite">
                {gwStatus === 'found' ? (
                  <>
                    <CheckCircle2 size={14} aria-hidden="true" />
                    {L(
                      '已检测到 LingoLoom 网关：AI、TTS 与在线词典请求会经由它转发。',
                      'LingoLoom gateway found — AI, TTS and online dictionary requests will go through it.',
                    )}
                  </>
                ) : gwStatus === 'missing' ? (
                  <>
                    <Info size={14} aria-hidden="true" />
                    {L(
                      '未检测到网关，将使用浏览器直连。若请求被 CORS 拦截，可配置网关后再试。',
                      'No gateway found — using direct browser requests. If CORS blocks them, configure a gateway and try again.',
                    )}
                  </>
                ) : (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    {L('正在检测网关…', 'Looking for a gateway…')}
                  </>
                )}
              </span>
            </div>

            <div className="set-gateway__foot">
              <p>
                <Lock size={13} aria-hidden="true" />
                {L(
                  '使用网关时，API Key 仅在请求期间经内存传给网关；网关不落盘、不记录日志。',
                  'With a gateway, your API key is passed in memory per request; the gateway neither persists nor logs it.',
                )}
              </p>
              <div className="set-gateway__links">
                <ExtLink href={GATEWAY_DOC_URL}>{L('网关协议', 'Gateway contract')}</ExtLink>
                <ExtLink href={SERVER_README_URL}>{L('部署说明', 'Self-hosting guide')}</ExtLink>
              </div>
            </div>
          </section>

          {/* Security notes */}
          <section className="set-security" aria-labelledby="set-security-title">
            <div className="set-security__head">
              <ShieldCheck size={17} aria-hidden="true" />
              <h3 id="set-security-title">{L('密钥与隐私', 'Keys & privacy')}</h3>
              <span>{L('三件小事，请放心。', 'Three things worth knowing.')}</span>
            </div>
            <div className="set-security__grid">
              <div>
                <Lock size={16} aria-hidden="true" />
                <strong>{L('只存本机', 'Stored on this device')}</strong>
                <p>
                  {L(
                    'API Key 与网关令牌保存在此浏览器的 localStorage，不随备份导出，也不会同步到任何 LingoLoom 服务。',
                    'API keys and gateway tokens live in this browser’s localStorage. They are excluded from backups and never synced to a LingoLoom service.',
                  )}
                </p>
              </div>
              <div>
                <EyeOff size={16} aria-hidden="true" />
                <strong>{L('不记录、不分析', 'Never logged or profiled')}</strong>
                <p>
                  {L(
                    'LingoLoom 不记录、不上传、不分析你的密钥或对话内容。在共享设备上使用后，请记得清空 Key。',
                    'LingoLoom does not log, upload or profile your keys or conversations. On a shared device, clear your key when you finish.',
                  )}
                </p>
              </div>
              <div>
                <Server size={16} aria-hidden="true" />
                <strong>{L('只发往你选择的服务', 'Only sent where you choose')}</strong>
                <p>
                  {L(
                    '测试与对话请求只发往所选供应商；启用网关时，密钥会随请求在内存中交给你的网关。',
                    'Tests and chats go only to the selected provider. With a gateway enabled, the key travels in memory with that request to your gateway.',
                  )}
                </p>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {/* ========================================================== */}
      {/* TAB 2 — VOICE & DICTIONARY                                 */}
      {/* ========================================================== */}
      {tab === 'voice' ? (
        <div
          key="voice"
          id="set-panel-voice"
          role="tabpanel"
          aria-labelledby="set-tab-voice"
          className="set-panel"
        >
          <div className="set-lead">
            <div>
              <div className="eyebrow">{L('02 · VOICE & DICTIONARY', '02 · VOICE & DICTIONARY')}</div>
              <h2>{L('让它开口，也让它听得懂。', 'Give it a voice — and a dictionary.')}</h2>
              <p>
                {L(
                  '选择朗读引擎、语速与词典来源。在线服务不可用时，会自动回退到本机能力。',
                  'Choose the voice engine, speed and dictionary sources. When an online service is unavailable, LingoLoom falls back to what runs locally.',
                )}
              </p>
            </div>
          </div>

          <section className="set-card set-voice" aria-labelledby="set-voice-title">
            <div className="set-card__head">
              <div className="set-card__title">
                <span className="set-icon" aria-hidden="true">
                  <Volume2 size={16} />
                </span>
                <div>
                  <h3 id="set-voice-title">{L('朗读引擎', 'Voice engine')}</h3>
                  <p>{L('决定课程、对话与试听时用哪种声音朗读。', 'Choose how lessons, replies and previews are read aloud.')}</p>
                </div>
              </div>
              <span
                className={`set-gw-pill ${
                  gwStatus === 'found' ? 'set-gw-pill--ok' : gwStatus === 'missing' ? 'set-gw-pill--off' : 'set-gw-pill--checking'
                }`}
              >
                {gwStatus === 'found' ? (
                  <>
                    <Wifi size={13} aria-hidden="true" />
                    {L('网关在线', 'Gateway online')}
                  </>
                ) : gwStatus === 'missing' ? (
                  <>
                    <WifiOff size={13} aria-hidden="true" />
                    {L('未检测到网关', 'No gateway')}
                  </>
                ) : (
                  <>
                    <span className="spinner" aria-hidden="true" />
                    {L('正在检测网关…', 'Checking gateway…')}
                  </>
                )}
              </span>
            </div>

            <div className="set-voice-grid" role="radiogroup" aria-label={L('朗读引擎', 'Voice engine')}>
              {SPEECH_OPTIONS.map((option) => {
                const selected = settings.speech.provider === option.id;
                const Icon = option.icon;
                return (
                  <label key={option.id} className={`set-voice-opt ${selected ? 'set-voice-opt--active' : ''}`}>
                    <input
                      type="radio"
                      name="set-speech-provider"
                      value={option.id}
                      className="sr-only"
                      checked={selected}
                      onChange={() => selectVoice(option.id)}
                    />
                    <span className="set-voice-opt__top">
                      <span className="set-voice-opt__icon" aria-hidden="true">
                        <Icon size={18} />
                      </span>
                      <span className="set-voice-opt__name">{L(option.zh, option.en)}</span>
                      <span className="set-radio" aria-hidden="true">
                        {selected ? <Check size={11} /> : null}
                      </span>
                    </span>
                    <span className="set-voice-opt__desc">{L(option.descZh, option.descEn)}</span>
                    <span
                      className={`set-voice-opt__hint ${
                        option.id === 'browser'
                          ? browserSpeech
                            ? 'is-ok'
                            : 'is-warn'
                          : gwStatus === 'found'
                            ? 'is-ok'
                            : gwStatus === 'missing'
                              ? 'is-warn'
                              : ''
                      }`}
                    >
                      {option.needsGateway ? (
                        gwStatus === 'found' ? (
                          <Wifi size={12} aria-hidden="true" />
                        ) : (
                          <WifiOff size={12} aria-hidden="true" />
                        )
                      ) : browserSpeech ? (
                        <CheckCircle2 size={12} aria-hidden="true" />
                      ) : (
                        <AlertCircle size={12} aria-hidden="true" />
                      )}
                      {voiceHint(option)}
                    </span>
                  </label>
                );
              })}
            </div>

            <p className="set-inline-note">
              <Info size={13} aria-hidden="true" />
              {L(
                'Edge TTS、gTTS 与 eSpeak NG 需要可用的 LingoLoom 网关（/api/tts）；不可用时会自动回退到浏览器语音。语音输入（听写）则始终使用浏览器 Web Speech API，是否可用取决于浏览器。',
                'Edge TTS, gTTS and eSpeak NG need a reachable LingoLoom gateway (/api/tts); if unavailable, LingoLoom falls back to browser speech automatically. Dictation always uses the browser’s Web Speech API, so availability depends on your browser.',
              )}
            </p>
          </section>

          <div className="set-voice-cols">
            {/* Playback */}
            <section className="set-card set-playback" aria-labelledby="set-playback-title">
              <div className="set-card__head">
                <div className="set-card__title">
                  <span className="set-icon" aria-hidden="true">
                    <Play size={16} />
                  </span>
                  <div>
                    <h3 id="set-playback-title">{L('播放与语速', 'Playback')}</h3>
                    <p>{L('控制自动朗读与整体语速。', 'Control auto-read and overall speed.')}</p>
                  </div>
                </div>
              </div>

              <div className="set-rows">
                <div className="set-row">
                  <div className="set-row__copy">
                    <strong>{L('自动朗读', 'Auto-speak')}</strong>
                    <p>
                      {L(
                        '课程切换段落或 AI 回复出现后，自动朗读内容。',
                        'Read new lesson segments and AI replies aloud automatically.',
                      )}
                    </p>
                  </div>
                  <Toggle
                    checked={settings.speech.autoSpeak}
                    onChange={(next) => updateSpeech({ autoSpeak: next })}
                    label={L('自动朗读', 'Auto-speak')}
                  />
                </div>

                <div className="set-rate">
                  <div className="set-rate__head">
                    <label htmlFor="set-rate" className="set-rate__label">
                      {L('语速', 'Speed')}
                    </label>
                    <span className="set-rate__value" aria-live="polite">
                      {formatRate(speechRate)}
                    </span>
                  </div>
                  <input
                    id="set-rate"
                    type="range"
                    min={0.7}
                    max={1.3}
                    step={0.05}
                    value={speechRate}
                    onChange={(event) => updateSpeech({ rate: Number(event.target.value) })}
                    className="set-range"
                    style={{ '--set-range-pct': `${((speechRate - 0.7) / 0.6) * 100}%` } as CSSProperties}
                    aria-label={L('语速', 'Speech rate')}
                    aria-valuetext={`${formatRate(speechRate)}`}
                  />
                  <div className="set-rate__scale" aria-hidden="true">
                    <span>0.7× {L('慢', 'slow')}</span>
                    <span>1.0×</span>
                    <span>1.3× {L('快', 'fast')}</span>
                  </div>
                  {Math.abs(speechRate - 1) > 0.001 ? (
                    <button type="button" className="set-field__link set-rate__reset" onClick={() => updateSpeech({ rate: 1 })}>
                      {L('恢复 1.0×', 'Reset to 1.0×')}
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="set-preview">
                <div className="set-preview__head">
                  <span className="eyebrow">{L('试听 · PREVIEW', 'PREVIEW')}</span>
                  <span className="set-preview__meta">
                    {language.name[locale]} · {accent.label[locale]}
                  </span>
                </div>
                <p className="set-preview__text">“{previewText}”</p>
                <div className="set-preview__actions">
                  <button
                    type="button"
                    className={`btn btn--sm ${testPlaying ? 'btn--secondary' : 'btn--primary'}`}
                    onClick={() => void handleTestVoice()}
                  >
                    {testPlaying ? (
                      <Square size={13} fill="currentColor" aria-hidden="true" />
                    ) : (
                      <Play size={14} fill="currentColor" aria-hidden="true" />
                    )}
                    {testPlaying ? L('停止试听', 'Stop preview') : L('试听', 'Test voice')}
                  </button>
                  <span className="set-preview__hint" role="status" aria-live="polite">
                    {previewHint}
                  </span>
                </div>
              </div>
            </section>

            {/* Integration status */}
            <section className="set-card set-integrations" aria-labelledby="set-integrations-title">
              <div className="set-card__head">
                <div className="set-card__title">
                  <span className="set-icon" aria-hidden="true">
                    <AudioLines size={16} />
                  </span>
                  <div>
                    <h3 id="set-integrations-title">{L('语音接入状态', 'Voice integration status')}</h3>
                    <p>{L('当前版本真正接入的能力，以及预留的适配位。', 'What ships today — and what is only an adapter slot for now.')}</p>
                  </div>
                </div>
              </div>

              <div className="set-int-group">
                <div className="set-int-label">
                  <span className="dot set-int-dot--live" aria-hidden="true" />
                  {L('已接入 · LIVE', 'LIVE NOW')}
                </div>
                <ul className="set-int-list">
                  {LIVE_INTEGRATIONS.map((item) => (
                    <li key={item.name}>
                      <span className="set-int-name">
                        {item.name}
                        <em>{L(item.zh, item.en)}</em>
                      </span>
                      <span className="set-int-tags">
                        <span className="set-kind">{item.kind}</span>
                        <span className="badge badge--green">{L('已接入', 'Live')}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="set-int-group set-int-group--planned">
                <div className="set-int-label">
                  <span className="dot" aria-hidden="true" />
                  {L('规划中 · 预留适配位', 'PLANNED · ADAPTER SLOTS')}
                </div>
                <ul className="set-int-list">
                  {PLANNED_INTEGRATIONS.map((item) => (
                    <li key={item.name}>
                      <span className="set-int-name">
                        {item.name}
                        <em>{L(item.zh, item.en)}</em>
                      </span>
                      <span className="set-int-tags">
                        <span className="set-kind">{item.kind}</span>
                        <span className="badge badge--gold">{L('规划中', 'Planned')}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </div>

              <p className="set-inline-note">
                <Info size={13} aria-hidden="true" />
                {L(
                  '当前版本仅提供 Browser / Edge / gTTS / eSpeak 四种朗读方式与浏览器听写。以下云端语音尚未接入，不会参与任何请求；它们只是为将来的适配器预留的位置。',
                  'This release only ships Browser / Edge / gTTS / eSpeak voices plus browser dictation. The cloud voices below are not wired yet and are never called — they are simply slots reserved for future adapters.',
                )}
              </p>
              <ExtLink href={PROVIDERS_DOC_URL}>
                <BookOpen size={13} aria-hidden="true" />
                {L('查看语音与数据源说明', 'Voice & data-source notes')}
              </ExtLink>
            </section>
          </div>

          {/* Dictionary */}
          <section className="set-card set-dictionary" aria-labelledby="set-dictionary-title">
            <div className="set-card__head">
              <div className="set-card__title">
                <span className="set-icon" aria-hidden="true">
                  <BookOpen size={16} />
                </span>
                <div>
                  <h3 id="set-dictionary-title">{L('词典来源', 'Dictionary sources')}</h3>
                  <p>
                    {L(
                      '点按课文或对话里的单词时，按“本地词库 → 在线来源”的顺序查找释义。',
                      'When you tap a word in a lesson or chat, LingoLoom looks it up in this order: local lexicon, then online sources.',
                    )}
                  </p>
                </div>
              </div>
              {!online ? (
                <span className="badge badge--gold">
                  <WifiOff size={12} aria-hidden="true" />
                  {L('当前离线', 'Offline')}
                </span>
              ) : null}
            </div>

            <div className="set-dict-list">
              <div className="set-dict-row set-dict-row--locked">
                <span className="set-dict-row__icon" aria-hidden="true">
                  <BookMarked size={17} />
                </span>
                <div className="set-dict-row__copy">
                  <div className="set-dict-row__name">
                    {L('本地词库', 'Local lexicon')}
                    <span className="badge badge--green">
                      <Lock size={10} aria-hidden="true" />
                      {L('始终开启', 'Always on')}
                    </span>
                  </div>
                  <p>
                    {L(
                      '内置词表、课文词汇与语块释义，离线也能用；始终作为第一层与最终回退。',
                      'Built-in glossary, lesson vocabulary and phrase meanings — available offline, always first in line and the final fallback.',
                    )}
                  </p>
                </div>
                <span className="set-dict-row__fixed">{L('本地 · 离线', 'Local · offline')}</span>
              </div>

              {DICTIONARY_OPTIONS.map((option) => {
                const enabled = settings.dictionary.sources.includes(option.id);
                return (
                  <div key={option.id} className="set-dict-row">
                    <span className="set-dict-row__icon" aria-hidden="true">
                      {option.id === 'dictionaryapi' ? <Globe size={17} /> : <Languages size={17} />}
                    </span>
                    <div className="set-dict-row__copy">
                      <div className="set-dict-row__name">
                        {option.name}
                        <span className="badge badge--neutral">{L(option.badgeZh, option.badgeEn)}</span>
                      </div>
                      <p>{L(option.descZh, option.descEn)}</p>
                    </div>
                    <Toggle
                      checked={enabled}
                      onChange={(next) => toggleDictSource(option.id, next)}
                      label={L(`启用 ${option.name}`, `Enable ${option.name}`)}
                    />
                  </div>
                );
              })}
            </div>

            <p className="set-inline-note">
              <Info size={13} aria-hidden="true" />
              {L(
                '在线来源需要联网，可能较慢或在部分地区不可用；查询失败时会自动回退到本地词库。Oxford Dictionaries API 目前仅为预留，不在界面中启用。',
                'Online sources need a network connection and can be slow or unavailable in some regions; failures fall back to the local lexicon automatically. Oxford Dictionaries API is reserved for the future and is not enabled here.',
              )}
            </p>

            <div className="set-credits">
              <div className="set-credits__head">
                <span className="eyebrow">{L('来源与致谢 · CREDITS', 'SOURCES & CREDITS')}</span>
                <ExtLink href={PROVIDERS_DOC_URL}>{L('数据源说明', 'Source notes')}</ExtLink>
              </div>
              <ul className="set-credit-grid">
                {DICTIONARY_CREDITS.map((credit) => (
                  <li key={credit.name} className={`set-credit set-credit--${credit.status}`}>
                    <span className="set-credit__dot" aria-hidden="true" />
                    <span className="set-credit__copy">
                      <strong>{credit.name}</strong>
                      <span>{L(credit.noteZh, credit.noteEn)}</span>
                    </span>
                    <span className="set-credit__tag">{L(CREDIT_STATUS_LABELS[credit.status].zh, CREDIT_STATUS_LABELS[credit.status].en)}</span>
                  </li>
                ))}
              </ul>
              <p className="set-credits__note">
                {L(
                  'Wiktionary 与 dictionaryapi.dev 已作为在线词典来源接入；“资料”类仅作参考致谢，未参与在线查询；“预留”与“调研”来源尚未接入。',
                  'Wiktionary and dictionaryapi.dev are wired as online dictionary sources. “Reference” entries are acknowledgements only and are not queried; “Reserved” and “Research” sources are not connected yet.',
                )}
              </p>
            </div>
          </section>
        </div>
      ) : null}

      {/* ========================================================== */}
      {/* TAB 3 — LEARNING PREFERENCES                               */}
      {/* ========================================================== */}
      {tab === 'learning' ? (
        <div
          key="learning"
          id="set-panel-learning"
          role="tabpanel"
          aria-labelledby="set-tab-learning"
          className="set-panel"
        >
          <div className="set-lead">
            <div>
              <div className="eyebrow">{L('03 · LEARNING PREFERENCES', '03 · LEARNING PREFERENCES')}</div>
              <h2>{L('按你的节奏来。', 'Learn at your own cadence.')}</h2>
              <p>
                {L(
                  '这些偏好会直接影响 AI 的用词、口音与每日目标；所有改动即时生效、自动保存。',
                  'These choices shape the AI’s wording, accent and your daily target. Every change applies instantly and saves itself.',
                )}
              </p>
            </div>
          </div>

          <div className="set-learning-grid">
            <div className="set-learning-main">
              {/* Profile */}
              <section className="set-card set-profile" aria-labelledby="set-profile-title">
                <div className="set-profile__head">
                  <Avatar name={profile.name || 'Learner'} size="lg" tone="gold" />
                  <div className="set-profile__name-wrap">
                    <label htmlFor="set-profile-name" className="field__label">
                      {L('怎么称呼你', 'What should we call you?')}
                    </label>
                    <input
                      id="set-profile-name"
                      className="input set-name-input"
                      value={profile.name}
                      onChange={(event) => updateProfile({ name: event.target.value })}
                      onBlur={commitName}
                      placeholder={L('你的名字', 'Your name')}
                      maxLength={32}
                      autoComplete="nickname"
                    />
                  </div>
                  {profile.isDemo ? (
                    <span className="badge badge--gold set-profile__demo">
                      <Sparkles size={11} aria-hidden="true" />
                      {L('示例档案', 'Demo profile')}
                    </span>
                  ) : (
                    <span className="badge badge--green set-profile__demo">
                      <BadgeCheck size={11} aria-hidden="true" />
                      {L('个人档案', 'Personal profile')}
                    </span>
                  )}
                </div>
                {profile.isDemo ? (
                  <p className="set-profile__demo-note">
                    <Info size={13} aria-hidden="true" />
                    {L(
                      '这是带示例数据的学习档案。随意把它改成你的样子；想清空重来，可到「数据与隐私」开始空白档案。',
                      'This profile comes with sample data. Make it yours — or start fresh from Data & privacy whenever you like.',
                    )}
                  </p>
                ) : null}

                <div className="set-profile__grid">
                  <div className="set-field">
                    <span className="field__label">{L('界面语言', 'Interface language')}</span>
                    <div className="segmented" role="group" aria-label={L('界面语言', 'Interface language')}>
                      <button
                        type="button"
                        className={`segmented__btn ${locale === 'zh' ? 'segmented__btn--active' : ''}`}
                        aria-pressed={locale === 'zh'}
                        onClick={() => updateProfile({ uiLocale: 'zh' })}
                      >
                        中文
                      </button>
                      <button
                        type="button"
                        className={`segmented__btn ${locale === 'en' ? 'segmented__btn--active' : ''}`}
                        aria-pressed={locale === 'en'}
                        onClick={() => updateProfile({ uiLocale: 'en' })}
                      >
                        English
                      </button>
                    </div>
                    <p className="field__hint">
                      {L('菜单、按钮与讲解语言立即切换。', 'Menus, buttons and explanations switch instantly.')}
                    </p>
                  </div>

                  <div className="set-field">
                    <span className="field__label">{L('外观', 'Appearance')}</span>
                    <div className="segmented" role="group" aria-label={L('外观', 'Appearance')}>
                      <button
                        type="button"
                        className={`segmented__btn ${profile.theme === 'light' ? 'segmented__btn--active' : ''}`}
                        aria-pressed={profile.theme === 'light'}
                        onClick={() => updateProfile({ theme: 'light' })}
                      >
                        <Sun size={14} aria-hidden="true" />
                        {L('日间', 'Light')}
                      </button>
                      <button
                        type="button"
                        className={`segmented__btn ${profile.theme === 'dark' ? 'segmented__btn--active' : ''}`}
                        aria-pressed={profile.theme === 'dark'}
                        onClick={() => updateProfile({ theme: 'dark' })}
                      >
                        <Moon size={14} aria-hidden="true" />
                        {L('夜间', 'Dark')}
                      </button>
                    </div>
                    <p className="field__hint">
                      {L('日间是暖纸色，夜间是深林绿；随你此刻的心情。', 'Warm paper by day, deep forest by night — whichever suits the moment.')}
                    </p>
                  </div>
                </div>
              </section>

              {/* Language, accent, level, goal */}
              <section className="set-card set-learn-card" aria-labelledby="set-language-title">
                <div className="set-card__head">
                  <div className="set-card__title">
                    <span className="set-icon" aria-hidden="true">
                      <Languages size={16} />
                    </span>
                    <div>
                      <h3 id="set-language-title">{L('我在学', 'I’m learning')}</h3>
                      <p>
                        {L(
                          '选择目标语言；切换后当前对话会重置，已收集的语块与错题会保留。',
                          'Pick your target language. Switching resets the current conversation but keeps your saved chunks and errors.',
                        )}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="set-lang-grid" role="radiogroup" aria-label={L('学习语言', 'Learning language')}>
                  {LANGUAGES.map((item) => {
                    const selected = item.code === profile.learningLanguage;
                    return (
                      <button
                        key={item.code}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        className={`set-lang ${selected ? 'set-lang--active' : ''}`}
                        onClick={() => changeLanguage(item.code)}
                      >
                        <span className="set-lang__badge" aria-hidden="true">
                          {item.badge}
                        </span>
                        <span className="set-lang__copy">
                          <strong>{item.name[locale]}</strong>
                          <span>{item.nativeName}</span>
                        </span>
                        {selected ? (
                          <span className="set-lang__check" aria-hidden="true">
                            <Check size={12} />
                          </span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <div className="set-learn__two">
                  <div className="set-field">
                    <label className="field__label" htmlFor="set-accent">
                      <span>{L('口音', 'Accent')}</span>
                      <span className="set-optional">
                        {language.accents.length} {L('种', 'options')}
                      </span>
                    </label>
                    <select
                      id="set-accent"
                      className="select"
                      value={accent.id}
                      onChange={(event) => updateProfile({ accentId: event.target.value })}
                    >
                      {language.accents.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.label[locale]} · {item.region}
                        </option>
                      ))}
                    </select>
                    <p className="field__hint">
                      {L(
                        'AI 的说话方式与 Edge TTS 音色会随口音调整；可到「声音与词典」试听。',
                        'The AI’s manner and the Edge TTS voice adapt to this accent. Preview it under Voice & dictionary.',
                      )}
                    </p>
                  </div>

                  <div className="set-field">
                    <span className="field__label">{L('当前水平', 'Level')}</span>
                    <div className="set-levels" role="radiogroup" aria-label={L('当前水平', 'Level')}>
                      {CEFR_LEVELS.map((level) => {
                        const selected = profile.level === level;
                        const shortLabel = LEVEL_LABELS[level][locale].split('·')[1]?.trim() || LEVEL_LABELS[level][locale];
                        return (
                          <button
                            key={level}
                            type="button"
                            role="radio"
                            aria-checked={selected}
                            className={`set-level ${selected ? 'set-level--active' : ''}`}
                            onClick={() => updateProfile({ level: level as Cefr })}
                            title={LEVEL_LABELS[level][locale]}
                          >
                            <strong>{level}</strong>
                            <span>{shortLabel}</span>
                          </button>
                        );
                      })}
                    </div>
                    <p className="field__hint">
                      {L(
                        '影响 AI 的用词难度与句子长度，随时可以调整。',
                        'Adjusts the coach’s vocabulary and sentence length. Change it whenever you like.',
                      )}
                    </p>
                  </div>
                </div>

                <div className="set-field">
                  <span className="field__label">
                    <span>{L('每日目标', 'Daily goal')}</span>
                    <span className="set-goal-value">
                      {profile.dailyGoalMin} {L('分钟', 'min')}
                    </span>
                  </span>
                  <div className="set-goals" role="radiogroup" aria-label={L('每日目标', 'Daily goal')}>
                    {DAILY_GOALS.map((min) => {
                      const selected = profile.dailyGoalMin === min;
                      return (
                        <button
                          key={min}
                          type="button"
                          role="radio"
                          aria-checked={selected}
                          className={`set-goal ${selected ? 'set-goal--active' : ''}`}
                          onClick={() => updateProfile({ dailyGoalMin: min })}
                        >
                          {min}
                          <small>min</small>
                        </button>
                      );
                    })}
                  </div>
                  <p className="field__hint">
                    {L(
                      '目标只是提醒，不会锁定内容；连续学习天数按实际练习自动计算。',
                      'A gentle target, not a lock. Your streak is counted from real practice.',
                    )}
                  </p>
                </div>
              </section>
            </div>

            {/* Summary recipe */}
            <aside className="set-learning-side">
              <section className="set-recipe" aria-labelledby="set-recipe-title">
                <div className="eyebrow set-recipe__eyebrow">
                  <Sparkles size={12} aria-hidden="true" />
                  {L('你的学习配方 · YOUR MIX', 'YOUR MIX')}
                </div>
                <div className="set-recipe__lang">
                  <span className="set-recipe__badge" aria-hidden="true">
                    {language.badge}
                  </span>
                  <div>
                    <h3 id="set-recipe-title">{language.name[locale]}</h3>
                    <p>
                      {language.nativeName} · {accent.label[locale]}
                    </p>
                  </div>
                </div>
                <ul className="set-recipe__list">
                  <li>
                    <span>
                      <GraduationCap size={14} aria-hidden="true" />
                      {L('当前水平', 'Level')}
                    </span>
                    <strong>{LEVEL_LABELS[profile.level][locale]}</strong>
                  </li>
                  <li>
                    <span>
                      <Target size={14} aria-hidden="true" />
                      {L('每日目标', 'Daily goal')}
                    </span>
                    <strong>
                      {profile.dailyGoalMin} {L('分钟', 'min')}
                    </strong>
                  </li>
                  <li>
                    <span>
                      <Languages size={14} aria-hidden="true" />
                      {L('界面语言', 'Interface')}
                    </span>
                    <strong>{isZh ? '中文' : 'English'}</strong>
                  </li>
                  <li>
                    <span>
                      <Palette size={14} aria-hidden="true" />
                      {L('外观', 'Appearance')}
                    </span>
                    <strong>{profile.theme === 'light' ? L('日间', 'Light') : L('夜间', 'Dark')}</strong>
                  </li>
                </ul>
                <p className="set-recipe__sentence">
                  {isZh
                    ? `用「${accent.label.zh}」口音，以 ${profile.level} 的水平，每天练 ${profile.dailyGoalMin} 分钟。`
                    : `${accent.label.en} accent, ${profile.level} level, ${profile.dailyGoalMin} minutes a day.`}
                </p>
                <div className="set-recipe__foot">
                  <Check size={13} aria-hidden="true" />
                  {L('改动即时生效并自动保存。', 'Changes apply instantly and save themselves.')}
                </div>
                <Link to="/talk" className="btn btn--on-dark btn--sm set-recipe__cta">
                  <MessageCircle size={14} aria-hidden="true" />
                  {L('去对话试试', 'Try it in Talk')}
                  <ArrowRight size={14} aria-hidden="true" />
                </Link>
              </section>
              <p className="set-learning-side__note">
                <Lock size={13} aria-hidden="true" />
                {L('这些偏好只保存在本机，不会上传。', 'These preferences stay on this device.')}
              </p>
            </aside>
          </div>
        </div>
      ) : null}

      {/* ========================================================== */}
      {/* TAB 4 — DATA & PRIVACY                                     */}
      {/* ========================================================== */}
      {tab === 'data' ? (
        <div
          key="data"
          id="set-panel-data"
          role="tabpanel"
          aria-labelledby="set-tab-data"
          className="set-panel"
        >
          <div className="set-lead">
            <div>
              <div className="eyebrow">{L('04 · DATA & PRIVACY', '04 · DATA & PRIVACY')}</div>
              <h2>{L('你的数据，你说了算。', 'Your data, your call.')}</h2>
              <p>
                {L(
                  '本地优先：没有账号，没有云端同步。随时备份、迁移，或重新开始。',
                  'Local-first: no account, no cloud sync. Back up, move or start over whenever you like.',
                )}
              </p>
            </div>
          </div>

          {/* Local-first explainer */}
          <section className="set-local" aria-labelledby="set-local-title">
            <div className="set-local__top">
              <div className="set-local__copy">
                <div className="eyebrow set-local__eyebrow">
                  <Lock size={12} aria-hidden="true" />
                  {L('本地优先 · LOCAL-FIRST', 'LOCAL-FIRST')}
                </div>
                <h2 id="set-local-title">{L('你的学习档案，住在这台设备里。', 'Your learning archive lives on this device.')}</h2>
                <p>
                  {L(
                    '没有账号，没有云端同步，也没有藏着掖着的追踪。LingoLoom 把档案、进度与设置写进浏览器的 localStorage；离线音频与数据包放在 IndexedDB。AI 请求只在你发起时，直接发往所选供应商或你自己的网关。',
                    'No account, no cloud sync, no hidden tracking. LingoLoom keeps your profile, progress and settings in this browser’s localStorage, and offline audio and packs in IndexedDB. AI requests only leave when you make them — straight to your chosen provider or your own gateway.',
                  )}
                </p>
              </div>
              <div className="set-local__stats" aria-label={L('本机档案概览', 'Local archive at a glance')}>
                <div>
                  <strong>{chunks.length}</strong>
                  <span>{L('语块', 'chunks')}</span>
                </div>
                <div>
                  <strong>{errors.length}</strong>
                  <span>{L('错题', 'errors')}</span>
                </div>
                <div>
                  <strong>{sessions.length}</strong>
                  <span>{L('对话记录', 'sessions')}</span>
                </div>
                <div>
                  <strong>{installedPacks.length}</strong>
                  <span>{L('离线包', 'packs')}</span>
                </div>
              </div>
            </div>
            <div className="set-local__pillars">
              <div>
                <span className="set-local__pillar-icon" aria-hidden="true">
                  <HardDrive size={16} />
                </span>
                <strong>{L('存在哪里', 'Where it lives')}</strong>
                <p>
                  {L(
                    '档案与设置：localStorage；离线音频、数据包：IndexedDB。清理浏览器数据会一并移除，记得先备份。',
                    'Profile & settings in localStorage; offline audio & packs in IndexedDB. Clearing site data removes them, so export a backup first.',
                  )}
                </p>
              </div>
              <div>
                <span className="set-local__pillar-icon" aria-hidden="true">
                  <ShieldCheck size={16} />
                </span>
                <strong>{L('谁会看到', 'Who can see it')}</strong>
                <p>
                  {L(
                    '只有你。LingoLoom 没有账号系统，也没有收集学习数据的服务器。',
                    'Only you. There is no account system and no LingoLoom server collecting your learning data.',
                  )}
                </p>
              </div>
              <div>
                <span className="set-local__pillar-icon" aria-hidden="true">
                  <Network size={16} />
                </span>
                <strong>{L('什么时候联网', 'When it goes online')}</strong>
                <p>
                  {L(
                    '只在你发起 AI 对话、在线查词或云端语音时联网，并只发往所选供应商或你的网关。',
                    'Only when you start AI chat, look up an online definition or use a cloud voice — and only to your provider or gateway.',
                  )}
                </p>
              </div>
            </div>
          </section>

          <div className="set-data-grid">
            {/* Backup */}
            <section className="set-card set-backup" aria-labelledby="set-backup-title">
              <div className="set-card__head">
                <div className="set-card__title">
                  <span className="set-icon" aria-hidden="true">
                    <Database size={16} />
                  </span>
                  <div>
                    <h3 id="set-backup-title">{L('备份与迁移', 'Backup & restore')}</h3>
                    <p>{L('把整个学习档案带走，或从另一台设备搬回来。', 'Take your whole archive with you — or bring it back from another device.')}</p>
                  </div>
                </div>
              </div>

              <div className="set-backup__actions">
                <button type="button" className="btn btn--primary btn--sm" onClick={handleExport}>
                  <Download size={15} aria-hidden="true" />
                  {L('导出学习档案', 'Export backup')}
                </button>
                <button type="button" className="btn btn--secondary btn--sm" onClick={openImportPicker}>
                  <Upload size={15} aria-hidden="true" />
                  {L('导入备份', 'Import backup')}
                </button>
                <input
                  ref={importInputRef}
                  type="file"
                  accept="application/json,.json"
                  className="set-file-input"
                  tabIndex={-1}
                  onChange={(event) => void handleImportFile(event)}
                  aria-hidden="true"
                />
              </div>

              <p className="set-backup__note">
                <ShieldCheck size={13} aria-hidden="true" />
                {L(
                  '备份包含：档案、设置、进度、语块、错题、对话记录、离线包元数据与自定义内容。不包含 API Key、网关令牌与离线音频文件 —— 导入后若缺少 Key 请重新填写；本机已填写的 Key 会保留。',
                  'Includes profile, settings, progress, chunks, errors, sessions, pack metadata and custom content. Excludes API keys, gateway tokens and offline audio files. If a key is missing after importing, re-enter it — keys already on this device are kept.',
                )}
              </p>

              {importError ? (
                <div className="set-result set-result--error" role="alert">
                  <AlertCircle size={18} aria-hidden="true" />
                  <div className="set-result__copy">
                    <strong>{L('导入失败', 'Import failed')}</strong>
                    <span>{importError}</span>
                  </div>
                </div>
              ) : null}

              {lastExport ? (
                <p className="set-backup__meta" role="status">
                  <CheckCircle2 size={13} aria-hidden="true" />
                  {L(`已导出备份 · ${lastExport}`, `Backup exported · ${lastExport}`)}
                </p>
              ) : null}
            </section>

            {/* Reset */}
            <section className="set-card set-reset" aria-labelledby="set-reset-title">
              <div className="set-card__head">
                <div className="set-card__title">
                  <span className="set-icon" aria-hidden="true">
                    <RotateCcw size={16} />
                  </span>
                  <div>
                    <h3 id="set-reset-title">{L('重新开始', 'Start over')}</h3>
                    <p>{L('两种方式：回到示例，或留一张白纸。', 'Two ways: return to the demo, or begin with a blank page.')}</p>
                  </div>
                </div>
              </div>
              <div className="set-reset__list">
                <div className="set-reset__row">
                  <div>
                    <strong>{L('恢复示例档案', 'Restore demo profile')}</strong>
                    <p>
                      {L(
                        '用 Mia 的示例档案与示例学习数据替换当前记录；保留 AI 设置、离线包与自定义内容。',
                        'Replace your records with Mia’s demo profile and sample data; keep AI settings, packs and custom content.',
                      )}
                    </p>
                  </div>
                  <button type="button" className="btn btn--secondary btn--sm" onClick={() => setConfirm({ kind: 'demo' })}>
                    <RotateCcw size={14} aria-hidden="true" />
                    {L('恢复示例', 'Restore demo')}
                  </button>
                </div>
                <div className="set-reset__row set-reset__row--danger">
                  <div>
                    <strong>{L('重置为空白档案', 'Start a blank profile')}</strong>
                    <p>
                      {L(
                        '清空学习进度、语块、错题与对话记录，保留 AI 设置与当前偏好。此操作无法撤销。',
                        'Clear progress, chunks, errors and sessions while keeping AI settings and your preferences. This cannot be undone.',
                      )}
                    </p>
                  </div>
                  <button type="button" className="btn btn--danger btn--sm" onClick={() => setConfirm({ kind: 'blank' })}>
                    <Trash2 size={14} aria-hidden="true" />
                    {L('清空重来', 'Start fresh')}
                  </button>
                </div>
              </div>
              <p className="set-inline-note">
                <Info size={13} aria-hidden="true" />
                {L(
                  '不确定选哪个？先导出备份，再放心尝试。两个操作都会先弹出确认。',
                  'Not sure? Export a backup first, then try either one. Both ask for confirmation.',
                )}
              </p>
            </section>
          </div>

          {/* Storage */}
          <section className="set-card set-storage" aria-labelledby="set-storage-title">
            <div className="set-card__head">
              <div className="set-card__title">
                <span className="set-icon" aria-hidden="true">
                  <HardDrive size={16} />
                </span>
                <div>
                  <h3 id="set-storage-title">{L('存储占用', 'Storage')}</h3>
                  <p>
                    {L(
                      '离线音频、缓存与浏览器为本站分配的空间。',
                      'Offline audio, caches and the space this browser sets aside for the site.',
                    )}
                  </p>
                </div>
              </div>
              <button
                type="button"
                className="icon-btn icon-btn--sm icon-btn--bordered"
                onClick={() => {
                  setStorage(undefined);
                  void storageEstimate().then((next) => setStorage(next));
                }}
                aria-label={L('重新估算存储占用', 'Recalculate storage usage')}
                title={L('重新估算存储占用', 'Recalculate storage usage')}
              >
                <RefreshCw size={14} aria-hidden="true" />
              </button>
            </div>

            {storage === undefined ? (
              <div className="set-storage__loading">
                <Spinner />
                {L('正在估算存储占用…', 'Estimating storage usage…')}
              </div>
            ) : storage === null ? (
              <p className="set-inline-note">
                <Info size={13} aria-hidden="true" />
                {L(
                  '此浏览器不提供存储估算；你可以到「离线包」查看已安装内容。',
                  'This browser does not report storage estimates. Check Offline packs for installed content.',
                )}
              </p>
            ) : (
              <>
                <div
                  className="set-storage__bar"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(storagePct)}
                  aria-label={L('存储占用比例', 'Storage used')}
                >
                  <span style={{ width: `${Math.max(storagePct, storagePct > 0 ? 1.5 : 0)}%` }} />
                </div>
                <div className="set-storage__meta">
                  <span>
                    <strong>{formatStorageBytes(storage.usage)}</strong> {L('已用', 'used')}
                  </span>
                  <span>
                    {L('浏览器配额约', 'Quota about')} {formatStorageBytes(storage.quota)}
                  </span>
                  <span className="set-storage__pct">{storagePct < 1 ? storagePct.toFixed(2) : storagePct.toFixed(1)}%</span>
                </div>
              </>
            )}

            <div className="set-storage__rows">
              <div>
                <span>
                  <Database size={14} aria-hidden="true" />
                  {L('已安装离线包', 'Installed offline packs')}
                </span>
                <span className="set-storage__row-end">
                  <strong>
                    {installedPacks.length} {L('个', 'packs')} · {formatStorageBytes(installedPackBytes)}
                  </strong>
                  <Link to="/offline" className="set-textlink">
                    {L('管理离线包', 'Manage packs')}
                    <ArrowRight size={13} aria-hidden="true" />
                  </Link>
                </span>
              </div>
              <div>
                <span>
                  <FileJson size={14} aria-hidden="true" />
                  {L('本机学习档案', 'Local learning archive')}
                </span>
                <strong>
                  {L(
                    `${chunks.length} 语块 · ${errors.length} 错题 · ${sessions.length} 次对话`,
                    `${chunks.length} chunks · ${errors.length} errors · ${sessions.length} sessions`,
                  )}
                  {localArchiveBytes > 0 ? (
                    <span className="set-storage__approx">
                      {' '}
                      · {L('约', '≈')} {formatStorageBytes(localArchiveBytes)}
                    </span>
                  ) : null}
                </strong>
              </div>
            </div>
            <p className="set-inline-note">
              <Info size={13} aria-hidden="true" />
              {L(
                '浏览器配额与用量为估算值，包含本站的缓存与离线音频，不一定只反映 LingoLoom 的学习数据。',
                'Quota and usage are browser estimates covering this site’s caches and offline audio, not only your LingoLoom learning data.',
              )}
            </p>
          </section>

          {/* About */}
          <section className="set-card set-about" aria-labelledby="set-about-title">
            <div className="set-about__top">
              <div className="set-about__brand">
                <BrandMark className="set-about__mark" />
                <div>
                  <h3 id="set-about-title">
                    LingoLoom <span>语织</span>
                  </h3>
                  <p>A studio for curious mouths.</p>
                </div>
              </div>
              <div className="set-about__badges">
                <span className="badge badge--neutral">v{APP_VERSION}</span>
                <span className="badge badge--neutral">MIT</span>
                <span className="badge badge--neutral">{L('内容 CC BY 4.0', 'Content CC BY 4.0')}</span>
              </div>
            </div>
            <p className="set-about__desc">
              {L(
                '一个本地优先的 AI 语言工作室：用真实情境、母语者角色扮演和语块复习，把“学过”变成“说得出”。',
                'A local-first AI language studio: real scenes, native-speaker roleplay and chunk review, turning “studied” into “said out loud”.',
              )}
            </p>
            <div className="set-about__links">
              <ExtLink href={GITHUB_URL}>
                <Heart size={13} aria-hidden="true" />
                {L('GitHub 源码', 'Source on GitHub')}
              </ExtLink>
              <ExtLink href={GATEWAY_DOC_URL}>
                <Server size={13} aria-hidden="true" />
                {L('网关协议', 'Gateway contract')}
              </ExtLink>
              <ExtLink href={PROVIDERS_DOC_URL}>
                <BookOpen size={13} aria-hidden="true" />
                {L('数据源与致谢', 'Sources & credits')}
              </ExtLink>
              <ExtLink href={CONTENT_SCHEMA_URL}>
                <FileJson size={13} aria-hidden="true" />
                {L('内容格式', 'Content schema')}
              </ExtLink>
            </div>
            <div className="set-about__foot">
              <span>Made for curious mouths.</span>
              <span>
                © 2026 LingoLoom · {L('本地优先，不追踪。', 'Local-first, no tracking.')}
              </span>
            </div>
          </section>
        </div>
      ) : null}

      {/* ---------------------------------------------------------- */}
      {/* Confirmation dialogs                                       */}
      {/* ---------------------------------------------------------- */}
      <Modal
        open={confirm?.kind === 'import'}
        onClose={() => setConfirm(null)}
        eyebrow={L('覆盖当前档案 · REPLACE ARCHIVE', 'REPLACE ARCHIVE')}
        title={L('导入这份备份？', 'Import this backup?')}
        footer={
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirm(null)}>
              {L('取消', 'Cancel')}
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={handleImportConfirm}>
              <Upload size={15} aria-hidden="true" />
              {L('导入并覆盖', 'Import & replace')}
            </button>
          </>
        }
      >
        {confirm?.kind === 'import' ? (
          <>
            <p className="set-modal__lead">
              {L(
                '将用这份备份替换当前的档案、学习进度与设置。此操作无法撤销，建议先导出当前备份。',
                'This replaces your current profile, learning progress and settings. It can’t be undone — export your current archive first if unsure.',
              )}
            </p>
            <div className="set-modal__file">
              <FileJson size={18} aria-hidden="true" />
              <div>
                <strong>{confirm.fileName}</strong>
                <span>{formatStamp(confirm.backup.exportedAt, locale) || L('未标注导出时间', 'Export time not recorded')}</span>
              </div>
            </div>
            <div className="set-modal__profile">
              <Avatar name={confirm.backup.profile.name || 'Learner'} size="sm" />
              <div>
                <strong>{confirm.backup.profile.name || 'Learner'}</strong>
                <span>
                  {languageNameOf(confirm.backup.profile.learningLanguage, locale)}
                  {typeof confirm.backup.profile.level === 'string' ? ` · ${confirm.backup.profile.level}` : ''}
                </span>
              </div>
            </div>
            <div className="set-modal__stats">
              <span>
                <strong>{confirm.backup.chunks.length}</strong>
                {L('语块', 'chunks')}
              </span>
              <span>
                <strong>{confirm.backup.errors.length}</strong>
                {L('错题', 'errors')}
              </span>
              <span>
                <strong>{confirm.backup.sessions.length}</strong>
                {L('对话', 'sessions')}
              </span>
              <span>
                <strong>{confirm.backup.installedPacks?.length ?? 0}</strong>
                {L('离线包', 'packs')}
              </span>
              <span>
                <strong>{Object.keys(confirm.backup.progress.activity ?? {}).length}</strong>
                {L('学习日', 'days')}
              </span>
            </div>
            <ul className="set-modal__notes">
              <li>
                <KeyRound size={14} aria-hidden="true" />
                <span>
                  {L(
                    '备份不含 API Key 与网关令牌；本机已填写的 Key 会保留。',
                    'API keys and gateway tokens aren’t in the backup; keys already on this device are kept.',
                  )}
                </span>
              </li>
              <li>
                <HardDrive size={14} aria-hidden="true" />
                <span>
                  {L(
                    '离线音频文件不在备份中；导入后缺少音频的课程会回退到在线播放。',
                    'Offline audio files are not included; lessons without local audio fall back to streaming.',
                  )}
                </span>
              </li>
              <li>
                <AlertCircle size={14} aria-hidden="true" />
                <span>
                  {L(
                    '导入会覆盖当前学习记录，无法撤销。',
                    'Importing overwrites your current learning history and can’t be undone.',
                  )}
                </span>
              </li>
            </ul>
          </>
        ) : null}
      </Modal>

      <Modal
        open={confirm?.kind === 'demo'}
        onClose={() => setConfirm(null)}
        eyebrow={L('示例数据 · DEMO DATA', 'DEMO DATA')}
        title={L('恢复示例档案？', 'Restore the demo profile?')}
        footer={
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirm(null)}>
              {L('取消', 'Cancel')}
            </button>
            <button type="button" className="btn btn--primary btn--sm" onClick={handleResetDemo}>
              <RotateCcw size={15} aria-hidden="true" />
              {L('恢复示例档案', 'Restore demo')}
            </button>
          </>
        }
      >
        <p className="set-modal__lead">
          {L(
            'Mia 的示例档案与示例学习数据会替换当前的档案、进度、语块、错题与对话记录。',
            'Mia’s demo profile and sample data will replace your current profile, progress, chunks, errors and sessions.',
          )}
        </p>
        <ul className="set-modal__notes">
          <li>
            <RotateCcw size={14} aria-hidden="true" />
            <span>
              {L(
                '会替换：档案、学习进度、语块、错题、对话记录与最近一次回顾。',
                'Replaced: profile, progress, chunks, errors, sessions and the last recap.',
              )}
            </span>
          </li>
          <li>
            <ShieldCheck size={14} aria-hidden="true" />
            <span>
              {L(
                '会保留：AI 设置与密钥、声音与词典偏好、离线包与自定义内容。',
                'Kept: AI settings and keys, voice and dictionary preferences, offline packs and custom content.',
              )}
            </span>
          </li>
          <li>
            <AlertCircle size={14} aria-hidden="true" />
            <span>
              {L(
                '当前学习记录会被覆盖，无法撤销。建议先导出备份。',
                'Your current learning history will be overwritten and can’t be undone. Export a backup first.',
              )}
            </span>
          </li>
        </ul>
      </Modal>

      <Modal
        open={confirm?.kind === 'blank'}
        onClose={() => setConfirm(null)}
        eyebrow={L('清空学习记录 · START FRESH', 'START FRESH')}
        title={L('重置为空白档案？', 'Start a blank profile?')}
        footer={
          <>
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setConfirm(null)}>
              {L('取消', 'Cancel')}
            </button>
            <button type="button" className="btn btn--danger btn--sm" onClick={handleResetBlank}>
              <Trash2 size={15} aria-hidden="true" />
              {L('清空并重新开始', 'Clear & start fresh')}
            </button>
          </>
        }
      >
        <p className="set-modal__lead">
          {L(
            '会清空当前的学习进度、语块、错题、对话记录与最近一次回顾，并建立一个空白档案。此操作无法撤销。',
            'This clears your progress, chunks, errors, sessions and last recap, and creates a blank profile. It can’t be undone.',
          )}
        </p>
        <ul className="set-modal__notes">
          <li>
            <Trash2 size={14} aria-hidden="true" />
            <span>
              {L(
                '会清空：学习进度、语块、错题、对话记录与最近回顾。',
                'Cleared: progress, chunks, errors, sessions and last recap.',
              )}
            </span>
          </li>
          <li>
            <ShieldCheck size={14} aria-hidden="true" />
            <span>
              {L(
                '会保留：AI 设置与密钥、声音与词典偏好、离线包与自定义内容。',
                'Kept: AI settings and keys, voice and dictionary preferences, offline packs and custom content.',
              )}
            </span>
          </li>
          <li>
            <Info size={14} aria-hidden="true" />
            <span>
              {L(
                '姓名（示例名 Mia 会改为 Learner）、界面语言、学习语言、口音、水平、每日目标与外观会沿用当前选择。',
                'Your name (Mia becomes Learner), interface language, learning language, accent, level, daily goal and appearance carry over.',
              )}
            </span>
          </li>
          <li>
            <AlertCircle size={14} aria-hidden="true" />
            <span>
              {L('如果还想保留现在的学习记录，请先取消并导出备份。', 'If you want to keep your current learning history, cancel and export a backup first.')}
            </span>
          </li>
        </ul>
      </Modal>
    </div>
  );
}
