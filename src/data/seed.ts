import type {
  AppSettings,
  Chunk,
  ConversationState,
  CustomContent,
  ErrorEntry,
  InstalledPack,
  Profile,
  Progress,
  SessionRecord,
} from '../types';
import { addDays, dateKey, daysAgo } from '../lib/date';
import { LIBRARY, PHRASEBOOK, SCENARIOS, allLessons, allScenarios } from './content';
import { getLanguage } from './languages';

export const EMPTY_CONVERSATION: ConversationState = {
  scenarioId: null,
  messages: [],
  taskProgress: [],
  emotion: 'warm',
  accentId: 'en-GB',
  level: 'B1',
  startedAt: null,
  demoIndex: 0,
  engine: null,
  pending: false,
  analyzing: false,
  error: null,
};

export const DEFAULT_SETTINGS: AppSettings = {
  activeProviderId: 'deepseek',
  connections: {
    deepseek: { providerId: 'deepseek', apiKey: '', model: 'deepseek-chat' },
  },
  speech: { provider: 'edge', autoSpeak: false, rate: 1, voice: '' },
  dictionary: { sources: ['local', 'dictionaryapi', 'wiktionary'] },
  autoCoach: true,
  correctionStyle: 'gentle',
  gatewayUrl: '',
  gatewayToken: '',
  autoTranslateReplies: false,
};

export const DEFAULT_PROFILE: Profile = {
  name: 'Mia',
  uiLocale: 'zh',
  learningLanguage: 'en',
  level: 'B1',
  accentId: 'en-GB',
  dailyGoalMin: 20,
  theme: 'light',
  isDemo: true,
  createdAt: daysAgo(12).toISOString(),
};

function seedProgress(): Progress {
  const activity: Progress['activity'] = {};
  const pattern = [
    { days: 6, minutes: 12, chats: 0, reviews: 4, lessons: 0 },
    { days: 5, minutes: 18, chats: 1, reviews: 5, lessons: 0 },
    { days: 4, minutes: 8, chats: 0, reviews: 2, lessons: 0 },
    { days: 3, minutes: 22, chats: 1, reviews: 6, lessons: 1 },
    { days: 2, minutes: 9, chats: 0, reviews: 3, lessons: 0 },
    { days: 1, minutes: 26, chats: 1, reviews: 8, lessons: 1 },
    { days: 0, minutes: 14, chats: 1, reviews: 3, lessons: 0 },
  ];
  for (const item of pattern) {
    activity[dateKey(addDays(new Date(), -item.days))] = {
      minutes: item.minutes,
      chats: item.chats,
      reviews: item.reviews,
      lessons: item.lessons,
    };
  }
  const enLessons = LIBRARY.filter((lesson) => lesson.language === 'en').sort((a, b) => a.id.localeCompare(b.id));
  const lessonProgress: Progress['lessonProgress'] = {};
  const completedLessonIds: string[] = [];
  if (enLessons[0]) {
    lessonProgress[enLessons[0].id] = { segment: 2, minutes: 6 };
  }
  if (enLessons[1]) {
    lessonProgress[enLessons[1].id] = {
      segment: enLessons[1].segments.length,
      completedAt: daysAgo(1).toISOString(),
      minutes: 8,
    };
    completedLessonIds.push(enLessons[1].id);
  }
  return { activity, lessonProgress, completedLessonIds };
}

function seedChunks(): Chunk[] {
  const now = Date.now();
  const dueOffsets = [-2 * 3600_000, -40 * 60_000, -5 * 60_000, 90 * 60_000, 4 * 3600_000, 22 * 3600_000];
  const chunks: Chunk[] = [];
  const englishPhrases = PHRASEBOOK.filter((phrase) => phrase.language === 'en').slice(0, 6);
  englishPhrases.forEach((phrase, index) => {
    chunks.push({
      id: `seed-phrase-${index + 1}`,
      text: phrase.text,
      meaning: phrase.translations.zh,
      meaningEn: phrase.translations.en,
      example: phrase.context?.zh,
      language: 'en',
      source: 'Starter pack',
      sourceId: phrase.id,
      tags: phrase.tags,
      due: new Date(now + (dueOffsets[index] ?? 24 * 3600_000)).toISOString(),
      intervalDays: [1, 2, 3, 4, 6, 9][index] ?? 1,
      ease: 2.5,
      reps: [2, 2, 3, 1, 2, 1][index] ?? 0,
      lapses: 0,
      createdAt: daysAgo(8).toISOString(),
    });
  });
  const enLessons = LIBRARY.filter((lesson) => lesson.language === 'en').sort((a, b) => a.id.localeCompare(b.id));
  const extra = enLessons[2]?.keyPhrases?.[0] ?? enLessons[0]?.keyPhrases?.[0];
  if (extra) {
    chunks.push({
      id: 'seed-lesson-chunk-1',
      text: extra.text,
      meaning: extra.meaning.zh,
      meaningEn: extra.meaning.en,
      example: extra.example,
      language: 'en',
      source: 'Library',
      sourceId: enLessons[2]?.id ?? enLessons[0]?.id,
      tags: ['daily'],
      due: new Date(now - 15 * 60_000).toISOString(),
      intervalDays: 2,
      ease: 2.5,
      reps: 1,
      lapses: 0,
      createdAt: daysAgo(3).toISOString(),
    });
  }
  return chunks;
}

function seedErrors(): ErrorEntry[] {
  return [
    {
      id: 'seed-error-1',
      wrong: 'I want order a flat white.',
      correct: "I'd like to order a flat white.",
      explanation: '点单时用 “I’d like to…” 比 “I want…” 更礼貌自然；order 前需要 to。',
      explanationEn: '“I’d like to…” is more polite and natural than “I want…” when ordering; “order” needs “to”.',
      category: 'naturalness',
      language: 'en',
      source: 'Café roleplay',
      sourceId: 'cafe',
      createdAt: daysAgo(2).toISOString(),
      mastered: false,
      occurrences: 2,
    },
    {
      id: 'seed-error-2',
      wrong: 'I am very boring today.',
      correct: "I'm really bored today.",
      explanation: 'boring 形容“令人无聊的”，bored 才是“感到无聊的”。',
      explanationEn: '“Boring” describes the thing; “bored” describes how you feel.',
      category: 'vocabulary',
      language: 'en',
      source: 'Free talk',
      createdAt: daysAgo(4).toISOString(),
      mastered: false,
      occurrences: 1,
    },
    {
      id: 'seed-error-3',
      wrong: "He don't know the answer.",
      correct: "He doesn't know the answer.",
      explanation: '第三人称单数 he/she/it 在一般现在时中用 doesn’t。',
      explanationEn: 'Use “doesn’t” with he/she/it in the present simple.',
      category: 'grammar',
      language: 'en',
      source: 'Job interview',
      createdAt: daysAgo(7).toISOString(),
      mastered: true,
      occurrences: 1,
    },
  ];
}

function seedSession(): SessionRecord | null {
  const scenario = SCENARIOS.find((item) => item.language === 'en') ?? SCENARIOS[0];
  if (!scenario) return null;
  const corrections = scenario.demo.flatMap((turn) =>
    (turn.corrections ?? []).map((correction, index) => ({
      wrong: correction.wrong,
      correct: correction.correct,
      explanation: correction.explanation.zh,
      explanationEn: correction.explanation.en,
      category: correction.category,
      id: `seed-session-corr-${index}-${Math.random().toString(36).slice(2, 6)}`,
    })),
  );
  const chunks = scenario.demo.flatMap((turn) => turn.chunks ?? []);
  const ended = daysAgo(1);
  ended.setHours(19, 40, 0, 0);
  const started = new Date(ended.getTime() - 11 * 60_000);
  return {
    id: 'seed-session-1',
    scenarioId: scenario.id,
    scenarioTitle: scenario.title,
    personaName: scenario.persona.name,
    language: scenario.language,
    accentId: scenario.accentId,
    emotion: scenario.defaultEmotion,
    startedAt: started.toISOString(),
    endedAt: ended.toISOString(),
    turns: scenario.demo.length,
    score: 86,
    taskProgress: scenario.tasks.map((task) => task.id),
    tasks: scenario.tasks,
    corrections,
    chunks,
    engine: 'demo',
    headline: {
      zh: '你已经能把话说完整，接下来是说得更像自己。',
      en: 'You can already finish the thought — next, make it sound like you.',
    },
    note: {
      zh: '这一场你的任务完成得很稳。下一次试着少用 “I want”，多用 “Could I… / I’d love to…”，语气会立刻松弛下来。',
      en: 'You completed the mission with confidence. Next time, trade “I want” for “Could I… / I’d love to…” and the whole exchange will feel more relaxed.',
    },
    strengths: ['kept the conversation going', 'asked a follow-up question', 'used the target phrases'],
    focus: ['soften requests with “Could I…?”', 'add one detail after each answer'],
  };
}

export interface AppData {
  profile: Profile;
  settings: AppSettings;
  progress: Progress;
  chunks: Chunk[];
  errors: ErrorEntry[];
  sessions: SessionRecord[];
  conversation: ConversationState;
  installedPacks: InstalledPack[];
  customContent: CustomContent;
  lastSession: SessionRecord | null;
}

export function buildDemoState(settings?: AppSettings): AppData {
  return {
    profile: { ...DEFAULT_PROFILE },
    settings: settings ? structuredClone(settings) : structuredClone(DEFAULT_SETTINGS),
    progress: seedProgress(),
    chunks: seedChunks(),
    errors: seedErrors(),
    sessions: [seedSession()].filter(Boolean) as SessionRecord[],
    conversation: { ...EMPTY_CONVERSATION },
    installedPacks: [],
    customContent: { lessons: [], lexicon: [], scenarios: [] },
    lastSession: null,
  };
}

export function buildBlankState(settings?: AppSettings, profile?: Partial<Profile>): AppData {
  const now = new Date().toISOString();
  return {
    profile: {
      name: 'Learner',
      uiLocale: 'zh',
      learningLanguage: 'en',
      level: 'B1',
      accentId: 'en-GB',
      dailyGoalMin: 20,
      theme: 'light',
      isDemo: false,
      createdAt: now,
      ...profile,
    },
    settings: settings ? structuredClone(settings) : structuredClone(DEFAULT_SETTINGS),
    progress: { activity: {}, lessonProgress: {}, completedLessonIds: [] },
    chunks: [],
    errors: [],
    sessions: [],
    conversation: { ...EMPTY_CONVERSATION },
    installedPacks: [],
    customContent: { lessons: [], lexicon: [], scenarios: [] },
    lastSession: null,
  };
}

/** Used by dashboard when it wants a lesson recommendation without reading the store directly. */
export function recommendedLessonId(language: string): string | undefined {
  const lessons = allLessons().filter((lesson) => lesson.language === language);
  return (lessons.find((lesson) => lesson.featured) ?? lessons[0])?.id;
}

export function recommendedScenarioId(language: string): string | undefined {
  return allScenarios().find((scenario) => scenario.language === language)?.id;
}

export function languageAccent(language: string, accentId: string) {
  const def = getLanguage(language as never);
  return def.accents.find((accent) => accent.id === accentId) ?? def.accents[0];
}
