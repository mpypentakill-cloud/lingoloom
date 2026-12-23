import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import type {
  CustomContent,
  InstalledPack,
  LanguageCode,
  Lesson,
  LocalizedText,
  PackManifest,
  PhraseEntry,
} from '../types';
import packsJson from '../data/packs.json';
import { LIBRARY, PHRASEBOOK, SCENARIOS, LEXICON, allLessons } from '../data/content';
import { useAppStore } from '../store';

export const BASE_URL = import.meta.env.BASE_URL || '/';

export interface StarterPackDef {
  id: string;
  language: LanguageCode;
  name: LocalizedText;
  description: LocalizedText;
  author: string;
  license: string;
  packVersion: string;
  lessonIds: string[];
}

export const STARTER_PACK_DEFS: StarterPackDef[] = (packsJson as Array<Omit<StarterPackDef, 'lessonIds'>>).map((pack) => ({
  ...pack,
  lessonIds: LIBRARY.filter((lesson) => lesson.language === pack.language).map((lesson) => lesson.id),
}));

export const STARTER_PACK_IDS = new Set(STARTER_PACK_DEFS.map((pack) => pack.id));

export interface PackIndexItem extends StarterPackDef {
  sizeBytes: number;
  audioCount: number;
  lessonCount: number;
  durationMin: number;
}

interface OfflineDB extends DBSchema {
  audio: { key: string; value: Blob };
  packs: { key: string; value: { manifest: PackManifest; installedAt: string; sizeBytes: number } };
}

let dbPromise: Promise<IDBPDatabase<OfflineDB>> | null = null;

function getDb(): Promise<IDBPDatabase<OfflineDB>> {
  if (!dbPromise) {
    dbPromise = openDB<OfflineDB>('lingoloom-offline', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('audio')) db.createObjectStore('audio');
        if (!db.objectStoreNames.contains('packs')) db.createObjectStore('packs');
      },
    });
  }
  return dbPromise;
}

export function packFileUrl(packId: string): string {
  return `${BASE_URL}packs/${packId}.lingopack`;
}

export function staticAudioUrl(lessonId: string, segmentIndex: number): string {
  return `${BASE_URL}audio/${lessonId}/${segmentIndex}.mp3`;
}

export function audioKey(packId: string, relativePath: string): string {
  return `${packId}:${relativePath}`;
}

export async function loadPackIndex(): Promise<PackIndexItem[]> {
  try {
    const response = await fetch(`${BASE_URL}packs/index.json`, { cache: 'no-cache' });
    if (response.ok) {
      const data = (await response.json()) as PackIndexItem[];
      if (Array.isArray(data) && data.length) return data;
    }
  } catch {
    // fall back to definitions
  }
  return STARTER_PACK_DEFS.map((pack) => {
    const lessons = LIBRARY.filter((lesson) => lesson.language === pack.language);
    return {
      ...pack,
      sizeBytes: 0,
      audioCount: lessons.reduce((count, lesson) => count + lesson.segments.length, 0),
      lessonCount: lessons.length,
      durationMin: lessons.reduce((total, lesson) => total + lesson.durationMin, 0),
    };
  });
}

function parseManifest(value: unknown): PackManifest {
  if (!value || typeof value !== 'object') throw new Error('Invalid pack manifest');
  const manifest = value as Partial<PackManifest>;
  if (manifest.format !== 'lingoloom.pack' || manifest.version !== 1) {
    throw new Error('Unsupported pack format');
  }
  if (typeof manifest.id !== 'string' || !/^[a-z0-9][a-z0-9-]{1,60}$/.test(manifest.id)) {
    throw new Error('Pack id is missing or invalid');
  }
  if (typeof manifest.name !== 'string' || !manifest.name.trim()) throw new Error('Pack name is missing');
  if (!Array.isArray(manifest.lessonIds)) manifest.lessonIds = [];
  if (!Array.isArray(manifest.audio)) manifest.audio = [];
  if (!manifest.description) manifest.description = { zh: manifest.name, en: manifest.name };
  return manifest as PackManifest;
}

export interface InstallResult {
  meta: InstalledPack;
  addedLessons: number;
}

/**
 * Install a `.lingopack` zip from an ArrayBuffer: stores audio blobs in IndexedDB,
 * registers the pack and merges embedded content for third-party packs.
 */
export async function installPackBuffer(
  buffer: ArrayBuffer,
  options: { sizeBytes?: number } = {},
): Promise<InstallResult> {
  let files: Record<string, Uint8Array>;
  try {
    files = unzipSync(new Uint8Array(buffer));
  } catch {
    throw new Error('无法解压：这不是一个有效的 .lingopack 文件。');
  }
  const manifestRaw = files['manifest.json'];
  if (!manifestRaw) throw new Error('数据包缺少 manifest.json。');
  let manifest: PackManifest;
  try {
    manifest = parseManifest(JSON.parse(strFromU8(manifestRaw)));
  } catch (error) {
    throw new Error(`数据包清单无法读取：${(error as Error).message}`);
  }
  let embedded: CustomContent = { lessons: [], lexicon: [], scenarios: [] };
  if (files['data.json']) {
    try {
      const data = JSON.parse(strFromU8(files['data.json'])) as {
        lessons?: Lesson[];
        lexicon?: CustomContent['lexicon'];
        scenarios?: CustomContent['scenarios'];
        phrases?: PhraseEntry[];
      };
      embedded = {
        lessons: Array.isArray(data.lessons) ? data.lessons : [],
        lexicon: Array.isArray(data.lexicon) ? data.lexicon : [],
        scenarios: Array.isArray(data.scenarios) ? data.scenarios : [],
      };
    } catch {
      throw new Error('数据包内容 data.json 无法解析。');
    }
  }
  const isStarter = STARTER_PACK_IDS.has(manifest.id);
  if (!isStarter && !embedded.lessons.length && !embedded.scenarios.length) {
    throw new Error('第三方数据包需要包含 data.json 内容（lessons 或 scenarios）。');
  }

  const audioEntries = Object.entries(files).filter(([name]) => name.startsWith('audio/') && name.length > 6);
  const sizeBytes = options.sizeBytes ?? buffer.byteLength;
  const installedAt = new Date().toISOString();
  const db = await getDb();
  const tx = db.transaction(['audio', 'packs'], 'readwrite');
  const audioStore = tx.objectStore('audio');
  const packStore = tx.objectStore('packs');
  try {
    const existingKeys = await audioStore.getAllKeys();
    for (const key of existingKeys) {
      if (String(key).startsWith(`${manifest.id}:`)) await audioStore.delete(key);
    }
    for (const [name, bytes] of audioEntries) {
      const mime = name.endsWith('.wav') ? 'audio/wav' : name.endsWith('.ogg') ? 'audio/ogg' : 'audio/mpeg';
      await audioStore.put(new Blob([bytes as BlobPart], { type: mime }), audioKey(manifest.id, name));
    }
    await packStore.put({ manifest, installedAt, sizeBytes }, manifest.id);
    await tx.done;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // ignore
    }
    throw new Error(`写入离线数据失败：${(error as Error).message}`);
  }

  const meta: InstalledPack = {
    id: manifest.id,
    name: manifest.name,
    version: manifest.packVersion ?? '1.0.0',
    language: manifest.language,
    installedAt,
    sizeBytes,
    audioCount: audioEntries.length,
    lessonIds: manifest.lessonIds,
    description: manifest.description,
  };
  const state = useAppStore.getState();
  if (!isStarter) {
    state.addCustomContent(manifest.id, embedded);
  }
  state.installPack(meta);
  return { meta, addedLessons: isStarter ? 0 : embedded.lessons.length };
}

/** Download a starter pack from the site and install it. */
export async function installStarterPack(
  packId: string,
  onProgress?: (ratio: number) => void,
): Promise<InstallResult> {
  const response = await fetch(packFileUrl(packId));
  if (!response.ok) throw new Error(`下载数据包失败（HTTP ${response.status}）。请检查该语言包是否已构建。`);
  const total = Number(response.headers.get('content-length') ?? 0);
  let buffer: ArrayBuffer;
  if (response.body) {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        chunks.push(value);
        received += value.byteLength;
        if (total > 0) onProgress?.(Math.min(0.98, received / total));
      }
    }
    const merged = new Uint8Array(received);
    let offset = 0;
    for (const chunk of chunks) {
      merged.set(chunk, offset);
      offset += chunk.byteLength;
    }
    buffer = merged.buffer;
  } else {
    buffer = await response.arrayBuffer();
  }
  onProgress?.(0.99);
  const result = await installPackBuffer(buffer, { sizeBytes: total || buffer.byteLength });
  onProgress?.(1);
  return result;
}

export async function installPackFile(file: File): Promise<InstallResult> {
  if (file.size > 96 * 1024 * 1024) throw new Error('数据包超过 96 MB 上限，请拆分后再导入。');
  if (!/\.(lingopack|zip)$/i.test(file.name)) throw new Error('请选择 .lingopack 文件。');
  return installPackBuffer(await file.arrayBuffer(), { sizeBytes: file.size });
}

export async function uninstallPack(packId: string): Promise<void> {
  const db = await getDb();
  const tx = db.transaction(['audio', 'packs'], 'readwrite');
  const audioStore = tx.objectStore('audio');
  try {
    const keys = await audioStore.getAllKeys();
    for (const key of keys) {
      if (String(key).startsWith(`${packId}:`)) await audioStore.delete(key);
    }
    await tx.objectStore('packs').delete(packId);
    await tx.done;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // ignore
    }
    throw error;
  }
  const state = useAppStore.getState();
  state.removeCustomContent(packId);
  state.uninstallPack(packId);
}

export interface ResolvedLessonAudio {
  urls: string[];
  offline: boolean;
  revoke: () => void;
}

/**
 * Resolve the audio for a lesson. If an installed pack contains the lesson's audio,
 * blob URLs are used; otherwise the app falls back to streaming from the site.
 */
export async function resolveLessonAudio(lesson: Lesson, installedPacks: InstalledPack[]): Promise<ResolvedLessonAudio> {
  const pack = installedPacks.find((item) => item.lessonIds.includes(lesson.id));
  if (pack) {
    try {
      const db = await getDb();
      const urls: string[] = [];
      const objectUrls: string[] = [];
      let allFound = true;
      for (let index = 0; index < lesson.segments.length; index += 1) {
        let blob = await db.get('audio', audioKey(pack.id, `audio/${lesson.id}/${index}.mp3`));
        if (!blob) blob = await db.get('audio', audioKey(pack.id, `audio/${lesson.id}/${index}.wav`));
        if (blob) {
          const url = URL.createObjectURL(blob);
          urls.push(url);
          objectUrls.push(url);
        } else {
          allFound = false;
          urls.push(staticAudioUrl(lesson.id, index));
        }
      }
      if (allFound) {
        return {
          urls,
          offline: true,
          revoke: () => objectUrls.forEach((url) => URL.revokeObjectURL(url)),
        };
      }
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    } catch {
      // fall back to streaming
    }
  }
  return {
    urls: lesson.segments.map((_, index) => staticAudioUrl(lesson.id, index)),
    offline: false,
    revoke: () => undefined,
  };
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** Export an installed pack (including its audio) as a `.lingopack` file. */
export async function exportInstalledPack(packId: string): Promise<void> {
  const db = await getDb();
  const record = await db.get('packs', packId);
  if (!record) throw new Error('找不到该离线包的数据，请重新安装。');
  const state = useAppStore.getState();
  const manifest: PackManifest = {
    ...record.manifest,
    audio: [...(record.manifest.audio ?? [])],
  };
  const lessons = allLessons(state.customContent).filter((lesson) => manifest.lessonIds.includes(lesson.id));
  const data = {
    lessons,
    lexicon: state.customContent.lexicon.filter((entry) => entry.packId === packId),
    scenarios: state.customContent.scenarios.filter((scenario) => scenario.packId === packId),
    phrases: [] as PhraseEntry[],
  };
  const files: Record<string, Uint8Array> = {
    'manifest.json': strToU8(JSON.stringify({ ...manifest, data })),
    'data.json': strToU8(JSON.stringify(data)),
  };
  for (const path of manifest.audio ?? []) {
    const blob = await db.get('audio', audioKey(packId, path));
    if (blob) files[path] = new Uint8Array(await blob.arrayBuffer());
  }
  if (!manifest.audio?.length) {
    for (const lesson of lessons) {
      for (let index = 0; index < lesson.segments.length; index += 1) {
        const path = `audio/${lesson.id}/${index}.mp3`;
        const blob = await db.get('audio', audioKey(packId, path));
        if (blob) files[path] = new Uint8Array(await blob.arrayBuffer());
      }
    }
  }
  const zipped = zipSync(files, { level: 6 });
  triggerDownload(new Blob([zipped as BlobPart], { type: 'application/zip' }), `${packId}.lingopack`);
}

/** Build a pack from all content currently available for a language (starter + imported). */
export async function exportLanguagePack(language: LanguageCode): Promise<void> {
  const state = useAppStore.getState();
  const lessons = allLessons(state.customContent).filter((lesson) => lesson.language === language);
  if (!lessons.length) throw new Error('当前语言还没有可导出的内容。');
  const manifest: PackManifest = {
    format: 'lingoloom.pack',
    version: 1,
    packVersion: '1.0.0',
    id: `${language}-personal-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}`,
    name: `LingoLoom · ${language.toUpperCase()} personal pack`,
    description: { zh: '由 LingoLoom 本地导出的语言数据包，包含当前语言内容与离线音频。', en: 'A language pack exported from LingoLoom with the current lessons and audio.' },
    language,
    createdAt: new Date().toISOString(),
    lessonIds: lessons.map((lesson) => lesson.id),
    scenarioIds: SCENARIOS.filter((scenario) => scenario.language === language).map((scenario) => scenario.id),
    audio: [],
    license: 'CC BY 4.0',
    author: 'LingoLoom',
  };
  const files: Record<string, Uint8Array> = {};
  const data = {
    lessons,
    lexicon: [...LEXICON, ...state.customContent.lexicon].filter((entry) => entry.language === language),
    scenarios: [...SCENARIOS, ...state.customContent.scenarios].filter((scenario) => scenario.language === language),
    phrases: PHRASEBOOK.filter((phrase) => phrase.language === language),
  };
  for (const lesson of lessons) {
    for (let index = 0; index < lesson.segments.length; index += 1) {
      const path = `audio/${lesson.id}/${index}.mp3`;
      try {
        const response = await fetch(staticAudioUrl(lesson.id, index));
        if (response.ok) {
          files[path] = new Uint8Array(await response.arrayBuffer());
          manifest.audio.push(path);
        }
      } catch {
        // content without audio still works via browser TTS
      }
    }
  }
  manifest.data = data;
  files['manifest.json'] = strToU8(JSON.stringify(manifest));
  files['data.json'] = strToU8(JSON.stringify(data));
  const zipped = zipSync(files, { level: 6 });
  triggerDownload(new Blob([zipped as BlobPart], { type: 'application/zip' }), `${manifest.id}.lingopack`);
}

export async function storageEstimate(): Promise<{ usage: number; quota: number } | null> {
  if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
  try {
    const estimate = await navigator.storage.estimate();
    return { usage: estimate.usage ?? 0, quota: estimate.quota ?? 0 };
  } catch {
    return null;
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  triggerDownload(blob, filename);
}

export function downloadJson(data: unknown, filename: string): void {
  triggerDownload(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), filename);
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
