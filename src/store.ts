import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type {
  ActivityDay,
  AppSettings,
  ChatMessage,
  Chunk,
  Connection,
  ConversationState,
  CorrectionSeed,
  CustomContent,
  DictionarySettings,
  EmotionId,
  ErrorEntry,
  InstalledPack,
  LanguageCode,
  Profile,
  Progress,
  ReviewGrade,
  Scenario,
  SessionRecord,
  SpeechSettings,
  ToastItem,
  UiLocale,
} from './types';
import {
  EMPTY_CONVERSATION,
  buildBlankState,
  buildDemoState,
  DEFAULT_SETTINGS,
} from './data/seed';
import { getLanguage } from './data/languages';
import { getProvider } from './data/providers';
import { addDays, dateKey } from './lib/date';

export type ChunkInput = Omit<
  Chunk,
  'id' | 'due' | 'intervalDays' | 'ease' | 'reps' | 'lapses' | 'createdAt'
> &
  Partial<Pick<Chunk, 'due' | 'intervalDays' | 'ease' | 'reps' | 'lapses' | 'createdAt'>>;

export type ErrorInput = Omit<ErrorEntry, 'id' | 'createdAt' | 'mastered' | 'occurrences'> &
  Partial<Pick<ErrorEntry, 'createdAt' | 'mastered' | 'occurrences'>>;

export interface AppState {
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
  toasts: ToastItem[];

  updateProfile: (patch: Partial<Profile>) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
  setConnection: (providerId: string, patch: Partial<Connection>) => void;
  setActiveProvider: (providerId: string) => void;
  updateSpeech: (patch: Partial<SpeechSettings>) => void;
  updateDictionary: (patch: Partial<DictionarySettings>) => void;

  addChunk: (input: ChunkInput) => string;
  reviewChunk: (id: string, grade: ReviewGrade) => void;
  removeChunk: (id: string) => void;

  addError: (input: ErrorInput) => string;
  toggleErrorMastered: (id: string) => void;
  removeError: (id: string) => void;

  recordActivity: (patch: Partial<ActivityDay>) => void;
  setLessonProgress: (lessonId: string, segment: number, minutes?: number) => void;
  completeLesson: (lessonId: string, totalSegments: number, minutes?: number) => void;

  beginConversation: (args: {
    scenarioId: string;
    emotion: EmotionId;
    accentId: string;
    level: Scenario['level'];
    engine: 'ai' | 'demo';
  }) => void;
  addMessage: (message: Omit<ChatMessage, 'id' | 'ts'> & { id?: string; ts?: number }) => string;
  updateMessage: (id: string, patch: Partial<ChatMessage>) => void;
  setConversation: (patch: Partial<ConversationState>) => void;
  toggleTask: (taskId: string) => void;
  clearConversation: () => void;
  saveSession: (session: SessionRecord) => void;
  clearLastSession: () => void;

  installPack: (pack: InstalledPack) => void;
  uninstallPack: (id: string) => void;
  addCustomContent: (packId: string, content: CustomContent) => void;
  removeCustomContent: (packId: string) => void;

  pushToast: (message: string, tone?: ToastItem['tone']) => void;
  dismissToast: (id: string) => void;
  resetDemo: () => void;
  resetBlank: (profile?: Partial<Profile>) => void;
  importState: (data: Partial<AppState>) => void;
}

function uid(prefix: string): string {
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${random}`;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
}

function applyReview(chunk: Chunk, grade: ReviewGrade, now: Date): Chunk {
  let intervalDays = chunk.intervalDays;
  let ease = chunk.ease;
  let lapses = chunk.lapses;
  let due = new Date(now);
  switch (grade) {
    case 'again':
      intervalDays = 0;
      ease = Math.max(1.3, ease - 0.2);
      lapses += 1;
      due = new Date(now.getTime() + 10 * 60_000);
      break;
    case 'hard':
      intervalDays = Math.max(1, Math.round((intervalDays || 1) * 1.2));
      ease = Math.max(1.3, ease - 0.05);
      due = addDays(now, intervalDays);
      break;
    case 'good':
      intervalDays = intervalDays <= 0 ? 1 : Math.max(1, Math.round(intervalDays * ease));
      ease = Math.min(3.2, ease + 0.05);
      due = addDays(now, intervalDays);
      break;
    case 'easy':
      intervalDays = Math.max(3, Math.round((intervalDays || 1) * ease * 1.5));
      ease = Math.min(3.2, ease + 0.15);
      due = addDays(now, intervalDays);
      break;
  }
  return { ...chunk, intervalDays, ease, lapses, due: due.toISOString(), reps: chunk.reps + 1 };
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => {
      const initial = buildDemoState();
      return {
        ...initial,
        toasts: [],

        updateProfile: (patch) =>
          set((state) => {
            const nextProfile = { ...state.profile, ...patch };
            if (patch.learningLanguage && patch.learningLanguage !== state.profile.learningLanguage) {
              const def = getLanguage(patch.learningLanguage);
              nextProfile.accentId = def.accents[0].id;
            }
            const languageChanged = patch.learningLanguage && patch.learningLanguage !== state.profile.learningLanguage;
            return {
              profile: nextProfile,
              ...(languageChanged ? { conversation: { ...EMPTY_CONVERSATION } } : {}),
            };
          }),

        updateSettings: (patch) => set((state) => ({ settings: { ...state.settings, ...patch } })),

        setConnection: (providerId, patch) =>
          set((state) => {
            const provider = getProvider(providerId);
            const existing = state.settings.connections[providerId] ?? {
              providerId,
              apiKey: '',
              model: provider.defaultModel,
              baseUrl: provider.baseUrl,
            };
            return {
              settings: {
                ...state.settings,
                connections: {
                  ...state.settings.connections,
                  [providerId]: { ...existing, ...patch, providerId },
                },
              },
            };
          }),

        setActiveProvider: (providerId) =>
          set((state) => {
            const provider = getProvider(providerId);
            if (!state.settings.connections[providerId]) {
              return {
                settings: {
                  ...state.settings,
                  activeProviderId: providerId,
                  connections: {
                    ...state.settings.connections,
                    [providerId]: {
                      providerId,
                      apiKey: '',
                      model: provider.defaultModel,
                      baseUrl: provider.baseUrl,
                    },
                  },
                },
              };
            }
            return { settings: { ...state.settings, activeProviderId: providerId } };
          }),

        updateSpeech: (patch) =>
          set((state) => ({ settings: { ...state.settings, speech: { ...state.settings.speech, ...patch } } })),

        updateDictionary: (patch) =>
          set((state) => ({
            settings: { ...state.settings, dictionary: { ...state.settings.dictionary, ...patch } },
          })),

        addChunk: (input) => {
          const state = get();
          const existing = state.chunks.find(
            (chunk) => chunk.language === input.language && normalize(chunk.text) === normalize(input.text),
          );
          if (existing) return existing.id;
          const id = uid('chunk');
          const chunk: Chunk = {
            id,
            text: input.text,
            meaning: input.meaning,
            meaningEn: input.meaningEn,
            example: input.example,
            language: input.language,
            source: input.source,
            sourceId: input.sourceId,
            tags: input.tags,
            due: input.due ?? new Date(Date.now() + 10 * 60_000).toISOString(),
            intervalDays: input.intervalDays ?? 0,
            ease: input.ease ?? 2.5,
            reps: input.reps ?? 0,
            lapses: input.lapses ?? 0,
            createdAt: input.createdAt ?? new Date().toISOString(),
          };
          set({ chunks: [chunk, ...state.chunks] });
          return id;
        },

        reviewChunk: (id, grade) => {
          const now = new Date();
          set((state) => ({
            chunks: state.chunks.map((chunk) => (chunk.id === id ? applyReview(chunk, grade, now) : chunk)),
            progress: bumpActivity(state.progress, { reviews: 1, minutes: 1 }, now),
          }));
        },

        removeChunk: (id) => set((state) => ({ chunks: state.chunks.filter((chunk) => chunk.id !== id) })),

        addError: (input) => {
          const state = get();
          const existing = state.errors.find(
            (entry) =>
              entry.language === input.language &&
              normalize(entry.wrong) === normalize(input.wrong) &&
              normalize(entry.correct) === normalize(input.correct),
          );
          if (existing) {
            set({
              errors: state.errors.map((entry) =>
                entry.id === existing.id
                  ? { ...entry, occurrences: entry.occurrences + 1, mastered: false }
                  : entry,
              ),
            });
            return existing.id;
          }
          const id = uid('err');
          const entry: ErrorEntry = {
            id,
            wrong: input.wrong,
            correct: input.correct,
            explanation: input.explanation,
            explanationEn: input.explanationEn,
            category: input.category,
            language: input.language,
            source: input.source,
            sourceId: input.sourceId,
            createdAt: input.createdAt ?? new Date().toISOString(),
            mastered: input.mastered ?? false,
            occurrences: input.occurrences ?? 1,
          };
          set({ errors: [entry, ...state.errors] });
          return id;
        },

        toggleErrorMastered: (id) =>
          set((state) => ({
            errors: state.errors.map((entry) =>
              entry.id === id ? { ...entry, mastered: !entry.mastered } : entry,
            ),
          })),

        removeError: (id) => set((state) => ({ errors: state.errors.filter((entry) => entry.id !== id) })),

        recordActivity: (patch) =>
          set((state) => ({ progress: bumpActivity(state.progress, patch, new Date()) })),

        setLessonProgress: (lessonId, segment, minutes) =>
          set((state) => {
            const previous = state.progress.lessonProgress[lessonId];
            return {
              progress: {
                ...state.progress,
                lessonProgress: {
                  ...state.progress.lessonProgress,
                  [lessonId]: {
                    ...previous,
                    segment: Math.max(previous?.segment ?? 0, segment),
                    minutes: (previous?.minutes ?? 0) + (minutes ?? 0),
                  },
                },
              },
            };
          }),

        completeLesson: (lessonId, totalSegments, minutes) =>
          set((state) => {
            const already = state.progress.completedLessonIds.includes(lessonId);
            const previous = state.progress.lessonProgress[lessonId];
            const progress: Progress = {
              ...state.progress,
              lessonProgress: {
                ...state.progress.lessonProgress,
                [lessonId]: {
                  segment: totalSegments,
                  completedAt: new Date().toISOString(),
                  minutes: (previous?.minutes ?? 0) + (minutes ?? 0),
                },
              },
              completedLessonIds: already
                ? state.progress.completedLessonIds
                : [...state.progress.completedLessonIds, lessonId],
            };
            return {
              progress: already ? progress : bumpActivity(progress, { lessons: 1 }, new Date()),
            };
          }),

        beginConversation: ({ scenarioId, emotion, accentId, level, engine }) =>
          set({
            conversation: {
              ...EMPTY_CONVERSATION,
              scenarioId,
              emotion,
              accentId,
              level,
              engine,
              startedAt: new Date().toISOString(),
            },
          }),

        addMessage: (message) => {
          const id = message.id ?? uid('msg');
          const full: ChatMessage = {
            ...message,
            id,
            ts: message.ts ?? Date.now(),
          };
          set((state) => ({ conversation: { ...state.conversation, messages: [...state.conversation.messages, full] } }));
          return id;
        },

        updateMessage: (id, patch) =>
          set((state) => ({
            conversation: {
              ...state.conversation,
              messages: state.conversation.messages.map((message) =>
                message.id === id ? { ...message, ...patch } : message,
              ),
            },
          })),

        setConversation: (patch) =>
          set((state) => ({ conversation: { ...state.conversation, ...patch } })),

        toggleTask: (taskId) =>
          set((state) => {
            const active = state.conversation.taskProgress.includes(taskId);
            return {
              conversation: {
                ...state.conversation,
                taskProgress: active
                  ? state.conversation.taskProgress.filter((id) => id !== taskId)
                  : [...state.conversation.taskProgress, taskId],
              },
            };
          }),

        clearConversation: () => set({ conversation: { ...EMPTY_CONVERSATION } }),

        saveSession: (session) =>
          set((state) => {
            const minutes = Math.max(1, Math.round((new Date(session.endedAt).getTime() - new Date(session.startedAt).getTime()) / 60_000));
            return {
              sessions: [session, ...state.sessions].slice(0, 50),
              lastSession: session,
              conversation: { ...EMPTY_CONVERSATION },
              progress: bumpActivity(state.progress, { chats: 1, minutes }, new Date()),
            };
          }),

        clearLastSession: () => set({ lastSession: null }),

        installPack: (pack) =>
          set((state) => ({
            installedPacks: [pack, ...state.installedPacks.filter((item) => item.id !== pack.id)],
          })),

        uninstallPack: (id) =>
          set((state) => ({ installedPacks: state.installedPacks.filter((pack) => pack.id !== id) })),

        addCustomContent: (packId, content) =>
          set((state) => {
            const lessons = content.lessons.map((lesson) => ({ ...lesson, packId }));
            const lexicon = content.lexicon.map((entry) => ({ ...entry, packId }));
            const scenarios = content.scenarios.map((scenario) => ({ ...scenario, packId }));
            const knownLessons = new Set(state.customContent.lessons.map((lesson) => lesson.id));
            const knownScenarios = new Set(state.customContent.scenarios.map((scenario) => scenario.id));
            const knownWords = new Set(
              state.customContent.lexicon.map((entry) => `${entry.language}:${entry.word.toLowerCase()}`),
            );
            return {
              customContent: {
                lessons: [
                  ...state.customContent.lessons,
                  ...lessons.filter((lesson) => !knownLessons.has(lesson.id)),
                ],
                scenarios: [
                  ...state.customContent.scenarios,
                  ...scenarios.filter((scenario) => !knownScenarios.has(scenario.id)),
                ],
                lexicon: [
                  ...state.customContent.lexicon,
                  ...lexicon.filter((entry) => !knownWords.has(`${entry.language}:${entry.word.toLowerCase()}`)),
                ],
              },
            };
          }),

        removeCustomContent: (packId) =>
          set((state) => ({
            customContent: {
              lessons: state.customContent.lessons.filter((lesson) => lesson.packId !== packId),
              lexicon: state.customContent.lexicon.filter((entry) => entry.packId !== packId),
              scenarios: state.customContent.scenarios.filter((scenario) => scenario.packId !== packId),
            },
          })),

        pushToast: (message, tone = 'success') => {
          const id = uid('toast');
          set((state) => ({ toasts: [...state.toasts.slice(-3), { id, message, tone }] }));
          if (typeof window !== 'undefined') {
            window.setTimeout(() => {
              const current = get().toasts;
              if (current.some((toast) => toast.id === id)) {
                set({ toasts: current.filter((toast) => toast.id !== id) });
              }
            }, 4200);
          }
        },

        dismissToast: (id) => set((state) => ({ toasts: state.toasts.filter((toast) => toast.id !== id) })),

        resetDemo: () => {
          const state = get();
          set({
            ...buildDemoState(state.settings),
            installedPacks: state.installedPacks,
            customContent: state.customContent,
            toasts: state.toasts,
          });
        },

        resetBlank: (profile) => {
          const state = get();
          set({
            ...buildBlankState(state.settings, profile),
            installedPacks: state.installedPacks,
            customContent: state.customContent,
            toasts: state.toasts,
          });
        },

        importState: (data) => {
          const state = get();
          const next: Partial<AppState> = {};
          if (data.profile) next.profile = { ...state.profile, ...data.profile };
          if (data.settings) {
            next.settings = {
              ...DEFAULT_SETTINGS,
              ...data.settings,
              speech: { ...DEFAULT_SETTINGS.speech, ...data.settings.speech },
              dictionary: { ...DEFAULT_SETTINGS.dictionary, ...data.settings.dictionary },
            };
          }
          if (data.progress) next.progress = data.progress;
          if (Array.isArray(data.chunks)) next.chunks = data.chunks;
          if (Array.isArray(data.errors)) next.errors = data.errors;
          if (Array.isArray(data.sessions)) next.sessions = data.sessions;
          if (Array.isArray(data.installedPacks)) next.installedPacks = data.installedPacks;
          if (data.customContent) next.customContent = data.customContent;
          if (data.conversation) next.conversation = { ...EMPTY_CONVERSATION, ...data.conversation, pending: false, analyzing: false };
          if ('lastSession' in data) next.lastSession = data.lastSession ?? null;
          set(next);
        },
      };
    },
    {
      name: 'lingoloom-state-v1',
      version: 1,
      partialize: (state) => ({ ...state, toasts: [] }),
      onRehydrateStorage: () => (state) => {
        if (!state) return;
        state.toasts = [];
        state.conversation = {
          ...state.conversation,
          pending: false,
          analyzing: false,
          error: null,
          messages: state.conversation.messages.map((message) =>
            message.streaming ? { ...message, streaming: false } : message,
          ),
        };
      },
    },
  ),
);

function bumpActivity(progress: Progress, patch: Partial<ActivityDay>, now: Date): Progress {
  const key = dateKey(now);
  const current = progress.activity[key] ?? { minutes: 0, chats: 0, reviews: 0, lessons: 0 };
  return {
    ...progress,
    activity: {
      ...progress.activity,
      [key]: {
        minutes: current.minutes + (patch.minutes ?? 0),
        chats: current.chats + (patch.chats ?? 0),
        reviews: current.reviews + (patch.reviews ?? 0),
        lessons: current.lessons + (patch.lessons ?? 0),
      },
    },
  };
}

/* ------------------------------------------------------------------ */
/* Selectors                                                           */
/* ------------------------------------------------------------------ */

export interface ActiveConnection {
  providerId: string;
  provider: ReturnType<typeof getProvider>;
  apiKey: string;
  model: string;
  baseUrl: string;
}

export function getActiveConnection(state: Pick<AppState, 'settings'> = useAppStore.getState()): ActiveConnection {
  const provider = getProvider(state.settings.activeProviderId);
  const connection = state.settings.connections[provider.id];
  return {
    providerId: provider.id,
    provider,
    apiKey: connection?.apiKey?.trim() ?? '',
    model: connection?.model?.trim() || provider.defaultModel,
    baseUrl: connection?.baseUrl?.trim() || provider.baseUrl,
  };
}

export function hasAiConfig(state: Pick<AppState, 'settings'> = useAppStore.getState()): boolean {
  const connection = getActiveConnection(state);
  if (!connection.model || !connection.baseUrl) return false;
  if (connection.provider.requiresKey && !connection.apiKey) return false;
  return true;
}

export function getDueChunks(state: Pick<AppState, 'chunks'> = useAppStore.getState(), now = Date.now()): Chunk[] {
  return state.chunks
    .filter((chunk) => new Date(chunk.due).getTime() <= now)
    .sort((a, b) => new Date(a.due).getTime() - new Date(b.due).getTime());
}

export function getNewChunksCount(state: Pick<AppState, 'chunks'> = useAppStore.getState()): number {
  return state.chunks.filter((chunk) => chunk.reps === 0).length;
}

export function getLanguageAccent(state: Pick<AppState, 'profile'>, language?: LanguageCode, accentId?: string) {
  const code = language ?? state.profile.learningLanguage;
  const def = getLanguage(code);
  return def.accents.find((accent) => accent.id === accentId) ?? def.accents[0];
}

export function getUiLocale(state: Pick<AppState, 'profile'> = useAppStore.getState()): UiLocale {
  return state.profile.uiLocale;
}

/** Used by the AI coach when auto-saving corrections. */
export function correctionFromSeed(seed: CorrectionSeed, index: number): CorrectionSeed & { id: string } {
  return { ...seed, id: `corr-${Date.now().toString(36)}-${index}` };
}
