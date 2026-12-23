/** Shared domain types for LingoLoom. Keep this file dependency-free. */

export type UiLocale = 'zh' | 'en';
export type LanguageCode = 'en' | 'es' | 'zh' | 'ja' | 'fr' | 'de' | 'ko' | 'it' | 'pt';
export type Cefr = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';
export type ThemeMode = 'light' | 'dark';

export interface LocalizedText {
  zh: string;
  en: string;
}

/* ------------------------------------------------------------------ */
/* Catalog                                                             */
/* ------------------------------------------------------------------ */

export interface AccentDef {
  id: string;
  label: LocalizedText;
  region: string;
  prompt: string;
  speechLang: string;
  /** Edge TTS voices used for generated library audio. */
  voiceA: string;
  voiceB: string;
}

export interface LanguageDef {
  code: LanguageCode;
  badge: string;
  name: LocalizedText;
  nativeName: string;
  speechLang: string;
  accents: AccentDef[];
}

export type EmotionId =
  | 'warm'
  | 'cheerful'
  | 'calm'
  | 'playful'
  | 'empathetic'
  | 'strict'
  | 'dramatic'
  | 'shy'
  | 'curious'
  | 'formal';

export interface EmotionDef {
  id: EmotionId;
  label: LocalizedText;
  emoji: string;
  prompt: string;
}

/* ------------------------------------------------------------------ */
/* Content library                                                     */
/* ------------------------------------------------------------------ */

export type LessonType = 'video' | 'podcast' | 'story' | 'dialogue' | 'news' | 'film';
export type ArtworkId =
  | 'cafe'
  | 'train'
  | 'market'
  | 'rain'
  | 'studio'
  | 'city'
  | 'ocean'
  | 'garden'
  | 'moon'
  | 'books'
  | 'tea'
  | 'mountain';

export type TopicId =
  | 'daily'
  | 'food'
  | 'travel'
  | 'work'
  | 'culture'
  | 'nature'
  | 'technology'
  | 'city'
  | 'health'
  | 'relationships'
  | 'news'
  | 'arts';

export interface TranscriptSegment {
  /** Stable within the lesson, e.g. "s1". Optional; a generated index is used as fallback. */
  id?: string;
  /** "A" and "B" get different voices. Omit for narration. */
  speaker?: 'A' | 'B';
  /** Text in the target language. */
  text: string;
  /** The same line rendered in each interface language. */
  translations: { zh: string; en: string };
  /** Contextual meanings for selected words/phrases in THIS line. Keys are lowercase words. */
  glossary?: Record<string, LocalizedText>;
  /** A tiny language/culture note shown below the line. */
  note?: LocalizedText;
}

export interface KeyPhrase {
  text: string;
  meaning: LocalizedText;
  example?: string;
}

export interface Lesson {
  id: string;
  /** Set when the lesson came from an imported third-party pack. */
  packId?: string;
  language: LanguageCode;
  accentId: string;
  type: LessonType;
  level: Cefr;
  title: string;
  subtitle: LocalizedText;
  summary: LocalizedText;
  durationMin: number;
  topics: TopicId[];
  art: ArtworkId;
  featured?: boolean;
  /** Optional legal / provenance note. */
  credit?: string;
  /** All segments are sequential; audio file for segment i lives at audio/<id>/<i>.mp3. */
  segments: TranscriptSegment[];
  keyPhrases: KeyPhrase[];
}

export interface LexiconSense {
  pos: string;
  definition: LocalizedText;
  example?: string;
  exampleTranslation?: LocalizedText;
}

export interface LexiconEntry {
  word: string;
  packId?: string;
  language: LanguageCode;
  phonetic?: string;
  cefr?: Cefr;
  senses: LexiconSense[];
}

export interface PhraseEntry {
  id: string;
  language: LanguageCode;
  text: string;
  translations: { zh: string; en: string };
  context?: LocalizedText;
  tags?: TopicId[];
}

/* ------------------------------------------------------------------ */
/* Roleplay                                                            */
/* ------------------------------------------------------------------ */

export type ErrorCategory =
  | 'grammar'
  | 'vocabulary'
  | 'register'
  | 'spelling'
  | 'pronunciation'
  | 'naturalness';

export interface CorrectionSeed {
  wrong: string;
  correct: string;
  explanation: LocalizedText;
  category: ErrorCategory;
}

export interface ChunkSeed {
  text: string;
  meaning: LocalizedText;
  example?: string;
}

export interface ScenarioTask {
  id: string;
  label: LocalizedText;
  hint?: LocalizedText;
}

export interface DemoLine {
  /** What the learner might say. */
  user: string;
  /** Scripted offline-demo reply. */
  reply: string;
  replyTranslation: LocalizedText;
  corrections?: CorrectionSeed[];
  chunks?: ChunkSeed[];
  /** Task id completed by this turn, if any. */
  taskId?: string;
}

export interface Persona {
  name: string;
  role: LocalizedText;
  bio: LocalizedText;
  avatar: string;
}

export interface Scenario {
  id: string;
  packId?: string;
  language: LanguageCode;
  category: 'food' | 'travel' | 'work' | 'daily' | 'health' | 'social' | 'culture' | 'study';
  level: Cefr;
  minutes: number;
  title: LocalizedText;
  subtitle: LocalizedText;
  description: LocalizedText;
  setting: LocalizedText;
  mission: LocalizedText;
  art: ArtworkId;
  accentId: string;
  defaultEmotion: EmotionId;
  persona: Persona;
  opening: { text: string; translation: LocalizedText };
  tasks: ScenarioTask[];
  starters: { text: string; translation?: LocalizedText }[];
  demo: DemoLine[];
}

/* ------------------------------------------------------------------ */
/* AI + app state                                                      */
/* ------------------------------------------------------------------ */

export interface Correction {
  id: string;
  wrong: string;
  correct: string;
  /** Explanation in the UI language at the time it was created. */
  explanation: string;
  explanationEn?: string;
  category: ErrorCategory;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  /** UI-language translation for assistant messages; null until requested. */
  translation?: string | null;
  ts: number;
  /** Coach corrections attached to a learner message. */
  corrections?: Correction[];
  /** Coach praise for this learner turn. */
  praise?: string;
  /** True while the assistant message is still streaming. */
  streaming?: boolean;
  /** Identifies offline demo replies. */
  engine?: 'ai' | 'demo' | 'error';
}

export interface Chunk {
  id: string;
  text: string;
  meaning: string;
  meaningEn?: string;
  example?: string;
  language: LanguageCode;
  source: string;
  sourceId?: string;
  tags?: string[];
  due: string;
  intervalDays: number;
  ease: number;
  reps: number;
  lapses: number;
  createdAt: string;
}

export type ReviewGrade = 'again' | 'hard' | 'good' | 'easy';

export interface ErrorEntry {
  id: string;
  wrong: string;
  correct: string;
  explanation: string;
  explanationEn?: string;
  category: ErrorCategory;
  language: LanguageCode;
  source: string;
  sourceId?: string;
  createdAt: string;
  mastered: boolean;
  occurrences: number;
}

export interface SessionRecord {
  id: string;
  scenarioId: string;
  scenarioTitle: LocalizedText;
  personaName: string;
  language: LanguageCode;
  accentId: string;
  emotion: EmotionId;
  startedAt: string;
  endedAt: string;
  turns: number;
  score: number;
  taskProgress: string[];
  tasks: ScenarioTask[];
  corrections: Correction[];
  chunks: ChunkSeed[];
  note?: LocalizedText;
  headline?: LocalizedText;
  strengths?: string[];
  focus?: string[];
  engine: 'ai' | 'demo';
}

export interface ConversationState {
  scenarioId: string | null;
  messages: ChatMessage[];
  taskProgress: string[];
  emotion: EmotionId;
  accentId: string;
  level: Cefr;
  startedAt: string | null;
  /** Index of the next offline demo line. */
  demoIndex: number;
  engine: 'ai' | 'demo' | null;
  pending: boolean;
  analyzing: boolean;
  error: string | null;
}

export interface Profile {
  name: string;
  uiLocale: UiLocale;
  learningLanguage: LanguageCode;
  level: Cefr;
  accentId: string;
  dailyGoalMin: number;
  theme: ThemeMode;
  isDemo: boolean;
  createdAt: string;
}

export interface Connection {
  providerId: string;
  apiKey: string;
  model: string;
  baseUrl?: string;
}

export interface SpeechSettings {
  provider: 'browser' | 'edge' | 'gtts' | 'espeak';
  autoSpeak: boolean;
  rate: number;
  /** Optional override; empty means use accent voice automatically. */
  voice: string;
}

export interface DictionarySettings {
  /** Ordered fallback chain. */
  sources: Array<'local' | 'dictionaryapi' | 'wiktionary' | 'oxford'>;
  oxfordAppId?: string;
  oxfordAppKey?: string;
}

export interface AppSettings {
  activeProviderId: string;
  connections: Record<string, Connection>;
  speech: SpeechSettings;
  dictionary: DictionarySettings;
  autoCoach: boolean;
  correctionStyle: 'gentle' | 'direct';
  gatewayUrl: string;
  gatewayToken: string;
  autoTranslateReplies: boolean;
}

export interface ActivityDay {
  minutes: number;
  chats: number;
  reviews: number;
  lessons: number;
}

export interface Progress {
  activity: Record<string, ActivityDay>;
  lessonProgress: Record<string, { segment: number; completedAt?: string; minutes?: number }>;
  completedLessonIds: string[];
}

export interface InstalledPack {
  id: string;
  name: string;
  version: string;
  language: LanguageCode;
  installedAt: string;
  sizeBytes: number;
  audioCount: number;
  lessonIds: string[];
  description?: LocalizedText;
}

export interface CustomContent {
  lessons: Lesson[];
  lexicon: LexiconEntry[];
  scenarios: Scenario[];
}

export interface ToastItem {
  id: string;
  message: string;
  tone: 'success' | 'info' | 'error';
}

export interface PackManifest {
  format: 'lingoloom.pack';
  version: 1;
  packVersion?: string;
  id: string;
  name: string;
  description: LocalizedText;
  language: LanguageCode;
  createdAt: string;
  lessonIds: string[];
  scenarioIds?: string[];
  audio: string[];
  /** Optional embedded content for third-party packs. */
  data?: {
    lessons?: Lesson[];
    lexicon?: LexiconEntry[];
    scenarios?: Scenario[];
    phrases?: PhraseEntry[];
  };
  license?: string;
  author?: string;
}

/* ------------------------------------------------------------------ */
/* AI provider catalog                                                 */
/* ------------------------------------------------------------------ */

export interface ProviderDef {
  id: string;
  name: string;
  tagline: LocalizedText;
  kind: 'openai' | 'anthropic';
  baseUrl: string;
  defaultModel: string;
  models: string[];
  requiresKey: boolean;
  local?: boolean;
  region: 'cn' | 'global' | 'local';
  mark: string;
  hue: string;
  docsUrl: string;
  keyUrl?: string;
}
