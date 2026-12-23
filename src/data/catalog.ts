import type {
  ArtworkId,
  Cefr,
  EmotionDef,
  EmotionId,
  ErrorCategory,
  LessonType,
  LocalizedText,
  TopicId,
} from '../types';

export const CEFR_LEVELS: Cefr[] = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export const LEVEL_LABELS: Record<Cefr, LocalizedText> = {
  A1: { zh: 'A1 · 入门', en: 'A1 · Starter' },
  A2: { zh: 'A2 · 基础', en: 'A2 · Elementary' },
  B1: { zh: 'B1 · 进阶', en: 'B1 · Intermediate' },
  B2: { zh: 'B2 · 中高级', en: 'B2 · Upper intermediate' },
  C1: { zh: 'C1 · 流利', en: 'C1 · Advanced' },
  C2: { zh: 'C2 · 精通', en: 'C2 · Mastery' },
};

export const EMOTIONS: EmotionDef[] = [
  { id: 'warm', label: { zh: '温暖', en: 'Warm' }, emoji: '☀️', prompt: 'Warm, encouraging and genuinely interested in the learner; like a kind friend.' },
  { id: 'cheerful', label: { zh: '开朗', en: 'Cheerful' }, emoji: '✨', prompt: 'Cheerful, upbeat and quick to laugh; light, energetic phrasing.' },
  { id: 'calm', label: { zh: '从容', en: 'Calm' }, emoji: '🌿', prompt: 'Calm, measured and reassuring; unhurried, soothing sentences.' },
  { id: 'playful', label: { zh: '俏皮', en: 'Playful' }, emoji: '😏', prompt: 'Playful, teasing and witty; light jokes and gentle banter, never mean.' },
  { id: 'empathetic', label: { zh: '共情', en: 'Empathetic' }, emoji: '💛', prompt: 'Empathetic and patient; validate feelings, give the learner room to think.' },
  { id: 'strict', label: { zh: '严格', en: 'Strict' }, emoji: '🎯', prompt: 'Strict but fair, like a demanding teacher; hold a high standard and nudge for precision.' },
  { id: 'dramatic', label: { zh: '戏精', en: 'Dramatic' }, emoji: '🎭', prompt: 'Dramatic, theatrical and expressive; playful exaggeration and vivid reactions.' },
  { id: 'shy', label: { zh: '腼腆', en: 'Shy' }, emoji: '🫣', prompt: 'Shy and soft-spoken at first; hesitant, modest phrasing that warms up as you talk.' },
  { id: 'curious', label: { zh: '好奇', en: 'Curious' }, emoji: '🔎', prompt: 'Curious and inquisitive; ask follow-up questions and show fascination with details.' },
  { id: 'formal', label: { zh: '正式', en: 'Formal' }, emoji: '🎩', prompt: 'Polite, polished and professional; formal register and courteous phrasing.' },
];

export const EMOTION_MAP: Record<EmotionId, EmotionDef> = Object.fromEntries(
  EMOTIONS.map((emotion) => [emotion.id, emotion]),
) as Record<EmotionId, EmotionDef>;

export const LESSON_TYPES: Array<{ id: LessonType; label: LocalizedText; short: LocalizedText }> = [
  { id: 'video', label: { zh: '短视频', en: 'Short video' }, short: { zh: '视频', en: 'Video' } },
  { id: 'podcast', label: { zh: '播客', en: 'Podcast' }, short: { zh: '播客', en: 'Podcast' } },
  { id: 'story', label: { zh: '故事', en: 'Story' }, short: { zh: '故事', en: 'Story' } },
  { id: 'dialogue', label: { zh: '日常对话', en: 'Daily dialogue' }, short: { zh: '对话', en: 'Dialogue' } },
  { id: 'news', label: { zh: '新闻', en: 'News' }, short: { zh: '新闻', en: 'News' } },
  { id: 'film', label: { zh: '影视片段', en: 'Film scene' }, short: { zh: '影视', en: 'Film' } },
];

export const LESSON_TYPE_MAP = Object.fromEntries(
  LESSON_TYPES.map((item) => [item.id, item]),
) as Record<LessonType, { id: LessonType; label: LocalizedText; short: LocalizedText }>;

export const TOPICS: Array<{ id: TopicId; label: LocalizedText }> = [
  { id: 'daily', label: { zh: '日常', en: 'Everyday' } },
  { id: 'food', label: { zh: '美食', en: 'Food' } },
  { id: 'travel', label: { zh: '旅行', en: 'Travel' } },
  { id: 'work', label: { zh: '职场', en: 'Work' } },
  { id: 'culture', label: { zh: '文化', en: 'Culture' } },
  { id: 'nature', label: { zh: '自然', en: 'Nature' } },
  { id: 'technology', label: { zh: '科技', en: 'Technology' } },
  { id: 'city', label: { zh: '城市', en: 'City' } },
  { id: 'health', label: { zh: '健康', en: 'Health' } },
  { id: 'relationships', label: { zh: '关系', en: 'Relationships' } },
  { id: 'news', label: { zh: '时事', en: 'Current affairs' } },
  { id: 'arts', label: { zh: '艺术', en: 'Arts' } },
];

export const TOPIC_MAP = Object.fromEntries(TOPICS.map((topic) => [topic.id, topic])) as Record<
  TopicId,
  { id: TopicId; label: LocalizedText }
>;

export const ARTWORKS: ArtworkId[] = [
  'cafe',
  'train',
  'market',
  'rain',
  'studio',
  'city',
  'ocean',
  'garden',
  'moon',
  'books',
  'tea',
  'mountain',
];

export const ERROR_CATEGORIES: Array<{ id: ErrorCategory; label: LocalizedText; color: string }> = [
  { id: 'grammar', label: { zh: '语法', en: 'Grammar' }, color: '#C56A3E' },
  { id: 'vocabulary', label: { zh: '词汇', en: 'Vocabulary' }, color: '#3D7A5B' },
  { id: 'register', label: { zh: '语域', en: 'Register' }, color: '#8B6E3E' },
  { id: 'spelling', label: { zh: '拼写', en: 'Spelling' }, color: '#A65858' },
  { id: 'pronunciation', label: { zh: '发音', en: 'Pronunciation' }, color: '#5D6E9C' },
  { id: 'naturalness', label: { zh: '地道度', en: 'Naturalness' }, color: '#8A5B8C' },
];

export const ERROR_CATEGORY_MAP = Object.fromEntries(
  ERROR_CATEGORIES.map((item) => [item.id, item]),
) as Record<ErrorCategory, { id: ErrorCategory; label: LocalizedText; color: string }>;

export const SCENARIO_CATEGORY_LABELS: Record<string, LocalizedText> = {
  food: { zh: '美食', en: 'Food' },
  travel: { zh: '旅行', en: 'Travel' },
  work: { zh: '职场', en: 'Work' },
  daily: { zh: '日常', en: 'Everyday' },
  health: { zh: '健康', en: 'Health' },
  social: { zh: '社交', en: 'Social' },
  culture: { zh: '文化', en: 'Culture' },
  study: { zh: '学习', en: 'Study' },
};
