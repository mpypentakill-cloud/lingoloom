import type {
  AppSettings,
  CustomContent,
  LanguageCode,
  LexiconEntry,
  LocalizedText,
  TranscriptSegment,
} from '../types';
import { allLexicon } from '../data/content';
import { ensureGateway, gatewayHeaders } from './gateway';

export interface ExternalDefinition {
  partOfSpeech: string;
  definition: string;
  example?: string;
}

export interface ExternalDictionary {
  source: 'dictionaryapi' | 'wiktionary';
  phonetic?: string;
  entries: ExternalDefinition[];
}

export interface LocalLookup {
  word: string;
  local: LexiconEntry[];
  contextual?: LocalizedText;
}

export interface LookupResult extends LocalLookup {
  phonetic?: string;
  external: ExternalDictionary | null;
  externalError?: string;
}

const LATIN_RE = /^[a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ'’-]*$/;

export function normalizeToken(raw: string, language: LanguageCode): string {
  let token = raw
    .trim()
    .replace(/^[\s“”"'‘’([{<«»—–\-，。！？；：、]+|[\s“”"'‘’)\]}>.!?,;:…—–\-，。！？；：、]+$/g, '');
  token = token.replace(/[’]/g, "'");
  if (language !== 'zh') token = token.toLowerCase();
  return token;
}

function findLocal(word: string, language: LanguageCode, custom?: CustomContent): LexiconEntry[] {
  const lexicon = allLexicon(custom);
  const target = word.toLowerCase();
  let matches = lexicon.filter((entry) => entry.language === language && entry.word.toLowerCase() === target);
  if (matches.length) return matches;
  // Tolerate simple English inflections so a click on "orders" still finds "order".
  if (language === 'en') {
    const candidates = new Set<string>();
    if (target.endsWith("'s")) candidates.add(target.slice(0, -2));
    if (target.endsWith('ies')) candidates.add(`${target.slice(0, -3)}y`);
    if (target.endsWith('es')) candidates.add(target.slice(0, -2));
    if (target.endsWith('s')) candidates.add(target.slice(0, -1));
    if (target.endsWith('ed')) {
      candidates.add(target.slice(0, -2));
      candidates.add(target.slice(0, -1));
    }
    if (target.endsWith('ing')) {
      candidates.add(target.slice(0, -3));
      candidates.add(`${target.slice(0, -3)}e`);
    }
    matches = lexicon.filter((entry) => entry.language === language && candidates.has(entry.word.toLowerCase()));
  }
  return matches;
}

function findGlossary(glossary: Record<string, LocalizedText> | undefined, word: string): LocalizedText | undefined {
  if (!glossary) return undefined;
  const target = word.toLowerCase();
  const keys = Object.keys(glossary);
  const exact = keys.find((key) => key.toLowerCase() === target);
  if (exact) return glossary[exact];
  const contains = keys
    .filter((key) => {
      const lower = key.toLowerCase();
      return lower.length >= 2 && (lower.includes(target) || target.includes(lower));
    })
    .sort((a, b) => b.length - a.length)[0];
  return contains ? glossary[contains] : undefined;
}

export function getLocalLookup(
  word: string,
  language: LanguageCode,
  segment?: TranscriptSegment,
  custom?: CustomContent,
): LocalLookup {
  const normalized = normalizeToken(word, language);
  return {
    word: normalized || word,
    local: normalized ? findLocal(normalized, language, custom) : [],
    contextual: findGlossary(segment?.glossary, normalized),
  };
}

function parseDictionaryApi(data: unknown): ExternalDictionary | null {
  if (!Array.isArray(data) || !data.length) return null;
  const first = data[0] as {
    phonetic?: string;
    phonetics?: Array<{ text?: string }>;
    meanings?: Array<{ partOfSpeech?: string; definitions?: Array<{ definition?: string; example?: string }> }>;
  };
  const entries: ExternalDefinition[] = [];
  for (const meaning of first.meanings ?? []) {
    for (const definition of meaning.definitions ?? []) {
      if (definition.definition) {
        entries.push({
          partOfSpeech: meaning.partOfSpeech ?? '',
          definition: definition.definition,
          example: definition.example,
        });
      }
    }
  }
  if (!entries.length) return null;
  const phonetic = first.phonetic ?? first.phonetics?.find((item) => item.text)?.text;
  return { source: 'dictionaryapi', phonetic, entries: entries.slice(0, 5) };
}

function parseWiktionary(data: unknown, language: LanguageCode): ExternalDictionary | null {
  if (!data || typeof data !== 'object') return null;
  const byLanguage = data as Record<string, Array<{ partOfSpeech?: string; definitions?: Array<{ definition?: string; examples?: string[] }> }>>;
  const preferred = byLanguage[language] ?? byLanguage.en ?? Object.values(byLanguage)[0];
  if (!Array.isArray(preferred)) return null;
  const entries: ExternalDefinition[] = [];
  for (const item of preferred) {
    for (const definition of item.definitions ?? []) {
      const text = (definition.definition ?? '').replace(/<[^>]+>/g, '').trim();
      if (text) {
        entries.push({
          partOfSpeech: item.partOfSpeech ?? '',
          definition: text,
          example: definition.examples?.[0]?.replace(/<[^>]+>/g, '').trim(),
        });
      }
    }
  }
  if (!entries.length) return null;
  return { source: 'wiktionary', entries: entries.slice(0, 5) };
}

function friendlyExternalError(error: unknown): string {
  if (error instanceof DOMException && error.name === 'TimeoutError') return '词典查询超时';
  return '在线词典暂时不可用';
}

async function fetchDictionaryApi(word: string, settings: AppSettings): Promise<ExternalDictionary | null> {
  const gateway = await ensureGateway(settings);
  if (gateway !== null) {
    try {
      const response = await fetch(
        `${gateway}/api/dictionary?source=dictionaryapi&word=${encodeURIComponent(word)}&lang=en`,
        { headers: gatewayHeaders(settings), signal: AbortSignal.timeout(9000) },
      );
      if (response.ok) {
        const data = (await response.json()) as { entries?: Array<{ partOfSpeech?: string; definitions?: Array<{ definition?: string; example?: string }> }>; phonetic?: string };
        const entries: ExternalDefinition[] = [];
        for (const entry of data.entries ?? []) {
          for (const definition of entry.definitions ?? []) {
            if (definition.definition) entries.push({ partOfSpeech: entry.partOfSpeech ?? '', definition: definition.definition, example: definition.example });
          }
        }
        if (entries.length) return { source: 'dictionaryapi', phonetic: data.phonetic, entries: entries.slice(0, 5) };
      }
    } catch {
      // fall through to direct attempt
    }
  }
  try {
    const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word)}`, {
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) return null;
    return parseDictionaryApi(await response.json());
  } catch {
    return null;
  }
}

async function fetchWiktionary(word: string, language: LanguageCode, settings: AppSettings): Promise<ExternalDictionary | null> {
  const gateway = await ensureGateway(settings);
  if (gateway !== null) {
    try {
      const response = await fetch(
        `${gateway}/api/dictionary?source=wiktionary&word=${encodeURIComponent(word)}&lang=${language}`,
        { headers: gatewayHeaders(settings), signal: AbortSignal.timeout(9000) },
      );
      if (response.ok) {
        const data = (await response.json()) as { entries?: Array<{ partOfSpeech?: string; definitions?: Array<{ definition?: string; example?: string }> }> };
        const entries: ExternalDefinition[] = [];
        for (const entry of data.entries ?? []) {
          for (const definition of entry.definitions ?? []) {
            if (definition.definition) entries.push({ partOfSpeech: entry.partOfSpeech ?? '', definition: definition.definition, example: definition.example });
          }
        }
        if (entries.length) return { source: 'wiktionary', entries: entries.slice(0, 5) };
      }
    } catch {
      // fall through to direct attempt
    }
  }
  try {
    const lang = language === 'en' ? 'en' : language;
    const response = await fetch(
      `https://${lang}.wiktionary.org/api/rest_v1/page/definition/${encodeURIComponent(word)}`,
      { signal: AbortSignal.timeout(8000), headers: { Accept: 'application/json' } },
    );
    if (!response.ok) return null;
    return parseWiktionary(await response.json(), language);
  } catch {
    return null;
  }
}

/**
 * Look up a word: local lexicon + contextual glossary first, then configured online
 * dictionaries. Never throws for online failures.
 */
export async function lookupWord(args: {
  word: string;
  language: LanguageCode;
  segment?: TranscriptSegment;
  settings: AppSettings;
  custom?: CustomContent;
}): Promise<LookupResult> {
  const { word, language, segment, settings, custom } = args;
  const local = getLocalLookup(word, language, segment, custom);
  const base: LookupResult = {
    ...local,
    phonetic: local.local[0]?.phonetic,
    external: null,
  };
  const sources = settings.dictionary.sources;
  let lastError: unknown;
  if (language === 'en' && sources.includes('dictionaryapi')) {
    try {
      const result = await fetchDictionaryApi(local.word, settings);
      if (result) {
        base.external = result;
        if (!base.phonetic) base.phonetic = result.phonetic;
        return base;
      }
    } catch (error) {
      lastError = error;
    }
  }
  if (sources.includes('wiktionary')) {
    try {
      const result = await fetchWiktionary(local.word, language, settings);
      if (result) {
        base.external = result;
        if (!base.phonetic) base.phonetic = result.phonetic;
        return base;
      }
    } catch (error) {
      lastError = error;
    }
  }
  if (!base.local.length && !base.external && lastError) base.externalError = friendlyExternalError(lastError);
  return base;
}

export function isLookupableToken(token: string): boolean {
  const trimmed = token.trim();
  if (!trimmed) return false;
  if (/^[\p{Script=Han}]+$/u.test(trimmed)) return trimmed.length >= 1;
  if (/^[a-zA-ZÀ-ÿ][a-zA-ZÀ-ÿ'’-]*$/.test(trimmed)) return trimmed.length >= 2;
  return false;
}

/** Tokenize a line for clickable lookup using Intl.Segmenter when available. */
export function tokenizeLine(text: string, language: LanguageCode): Array<{ text: string; lookupable: boolean }> {
  const locale = language === 'zh' ? 'zh-CN' : language === 'ja' ? 'ja-JP' : language;
  try {
    const Segmenter = (Intl as unknown as { Segmenter?: new (locale: string, options: { granularity: string }) => { segment: (input: string) => Iterable<{ segment: string }> } }).Segmenter;
    if (Segmenter) {
      const segmenter = new Segmenter(locale, { granularity: 'word' });
      return Array.from(segmenter.segment(text)).map((part) => ({
        text: part.segment,
        lookupable: isLookupableToken(part.segment),
      }));
    }
  } catch {
    // fall through to a simple regex
  }
  return text.split(/(\s+|[.,!?;:…—–"“”()])/).filter(Boolean).map((part) => ({
    text: part,
    lookupable: isLookupableToken(part),
  }));
}

export { LATIN_RE };
