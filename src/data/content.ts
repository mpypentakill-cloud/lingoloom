import type {
  CustomContent,
  LanguageCode,
  Lesson,
  LexiconEntry,
  PhraseEntry,
  Scenario,
  ScenarioTask,
} from '../types';
import libraryJson from './library.json';
import lexiconJson from './lexicon.json';
import phrasebookJson from './phrasebook.json';
import scenariosJson from './scenarios.json';
import { getLanguage } from './languages';

export const LIBRARY = libraryJson as Lesson[];
export const LEXICON = lexiconJson as LexiconEntry[];
export const PHRASEBOOK = phrasebookJson as PhraseEntry[];
export const SCENARIOS = scenariosJson as Scenario[];

export const EMPTY_CUSTOM_CONTENT: CustomContent = { lessons: [], lexicon: [], scenarios: [] };

export function allLessons(custom: CustomContent = EMPTY_CUSTOM_CONTENT): Lesson[] {
  if (!custom.lessons.length) return LIBRARY;
  const seen = new Set(LIBRARY.map((item) => item.id));
  return [...LIBRARY, ...custom.lessons.filter((item) => !seen.has(item.id))];
}

export function allScenarios(custom: CustomContent = EMPTY_CUSTOM_CONTENT): Scenario[] {
  if (!custom.scenarios.length) return SCENARIOS;
  const seen = new Set(SCENARIOS.map((item) => item.id));
  return [...SCENARIOS, ...custom.scenarios.filter((item) => !seen.has(item.id))];
}

export function allLexicon(custom: CustomContent = EMPTY_CUSTOM_CONTENT): LexiconEntry[] {
  if (!custom.lexicon.length) return LEXICON;
  const seen = new Set(LEXICON.map((item) => `${item.language}:${item.word.toLowerCase()}`));
  return [
    ...LEXICON,
    ...custom.lexicon.filter((item) => !seen.has(`${item.language}:${item.word.toLowerCase()}`)),
  ];
}

export function lessonsForLanguage(code: LanguageCode, custom?: CustomContent): Lesson[] {
  return allLessons(custom).filter((lesson) => lesson.language === code);
}

export function scenariosForLanguage(code: LanguageCode, custom?: CustomContent): Scenario[] {
  return allScenarios(custom).filter((scenario) => scenario.language === code);
}

export function lessonById(id: string, custom?: CustomContent): Lesson | undefined {
  return allLessons(custom).find((lesson) => lesson.id === id);
}

export function scenarioById(id: string, custom?: CustomContent): Scenario | undefined {
  return allScenarios(custom).find((scenario) => scenario.id === id);
}

/** A light-hearted open-ended companion used when no scripted scenario fits. */
export function freeTalkScenario(language: LanguageCode, accentId?: string, level: Scenario['level'] = 'B1'): Scenario {
  const def = getLanguage(language);
  const accent = def.accents.find((a) => a.id === accentId) ?? def.accents[0];
  const openingByLanguage: Record<string, string> = {
    en: "Hey, I'm Alex. I've got a free hour and a good cup of coffee. What's been on your mind lately?",
    es: 'Hola, soy Alex. Tengo una hora libre y un buen café. ¿Qué tienes en mente últimamente?',
    zh: '嗨，我是阿哲。刚好有一小时空闲，咖啡也还热着。你最近在想些什么？',
    ja: 'やあ、アレックスです。ちょうど一時間空いて、コーヒーも美味しいところです。最近、何を考えていますか？',
    fr: 'Salut, moi c’est Alex. J’ai une petite heure devant moi et un bon café. Qu’est-ce qui t’occupe l’esprit en ce moment ?',
    de: 'Hey, ich bin Alex. Ich habe gerade eine freie Stunde und einen guten Kaffee. Was beschäftigt dich zurzeit?',
    ko: '안녕, 나는 알렉스야. 마침 한 시간이 비고 커피도 맛있어. 요즘 무슨 생각을 하고 있어?',
    it: 'Ehi, sono Alex. Ho un’oretta libera e un buon caffè. A cosa stai pensando ultimamente?',
    pt: 'Oi, sou o Alex. Tenho uma horinha livre e um bom café. No que você anda pensando ultimamente?',
  };
  return {
    id: 'free-talk',
    language,
    category: 'daily',
    level,
    minutes: 8,
    title: { zh: '自由对话', en: 'Free talk' },
    subtitle: { zh: `和一位${def.name.zh}母语者随便聊聊`, en: `An unhurried chat with a native ${def.nativeName} speaker` },
    description: {
      zh: '没有剧本，没有任务卡。带上你此刻真正想聊的事，像朋友一样开口。',
      en: 'No script, no task cards. Bring whatever is actually on your mind and talk like friends.',
    },
    setting: { zh: '一间安静的街角咖啡馆，窗外刚好有阳光。', en: 'A quiet corner café with sunlight spilling through the window.' },
    mission: { zh: '放松地说三分钟，遇到卡壳就换一种说法。', en: 'Speak for three relaxed minutes; if you get stuck, say it another way.' },
    art: 'cafe',
    accentId: accent.id,
    defaultEmotion: 'warm',
    persona: {
      name: 'Alex',
      role: { zh: '好奇的咖啡馆常客', en: 'Curious café regular' },
      bio: { zh: '喜欢听故事，也善于把话头轻轻递回给你。', en: 'Loves a good story and knows how to hand the conversation back to you.' },
      avatar: 'A',
    },
    opening: {
      text: openingByLanguage[language] ?? openingByLanguage.en,
      translation: {
        zh: '嗨，我是 Alex。刚好有一小时空闲，咖啡也还热着。你最近在想些什么？',
        en: "Hey, I'm Alex. I've got a free hour and a good cup of coffee. What's been on your mind lately?",
      },
    },
    tasks: defaultTasksForLanguage(language),
    starters: [
      { text: 'Tell me about your week so far.' },
      { text: 'What do you like to do on a slow Sunday?' },
      { text: 'I’ve been thinking about…' },
    ],
    demo: [],
  };
}

export function defaultTasksForLanguage(language: LanguageCode): ScenarioTask[] {
  if (language === 'zh') {
    return [
      { id: 'small-talk', label: { zh: '用中文打个招呼并介绍自己', en: 'Say hello and introduce yourself in Chinese' } },
      { id: 'ask-question', label: { zh: '向对方提一个开放式问题', en: 'Ask one open-ended question' } },
      { id: 'share-more', label: { zh: '围绕一个话题多说两句', en: 'Add two more sentences on one topic' } },
    ];
  }
  return [
    { id: 'small-talk', label: { zh: '放松地开启对话', en: 'Open the conversation naturally' } },
    { id: 'ask-question', label: { zh: '向对方提一个开放式问题', en: 'Ask one open-ended question' } },
    { id: 'share-more', label: { zh: '围绕一个话题多说两句', en: 'Add two more sentences on one topic' } },
  ];
}
