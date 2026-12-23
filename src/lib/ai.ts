import type {
  AppSettings,
  ChatMessage,
  EmotionDef,
  LanguageDef,
  LocalizedText,
  Scenario,
  UiLocale,
} from '../types';
import { getActiveConnection } from '../store';
import { ensureGateway, gatewayHeaders } from './gateway';
import {
  buildCoachSystem,
  buildCoachUser,
  buildContextExplanationUser,
  buildRoleplaySystem,
  buildSummarySystem,
  buildSummaryUser,
  buildTranslateSystem,
  loc,
} from './prompts';
import { getAccent, getLanguage } from '../data/languages';
import { EMOTION_MAP } from '../data/catalog';

export class AiError extends Error {
  status: number;
  code: string;
  constructor(message: string, status = 0, code = 'UNKNOWN') {
    super(message);
    this.name = 'AiError';
    this.status = status;
    this.code = code;
  }
}

export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

interface RunArgs {
  settings: AppSettings;
  system?: string;
  messages: ChatTurn[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

interface StreamArgs extends RunArgs {
  onDelta?: (delta: string) => void;
}

function redact(value: string): string {
  return value
    .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[key]')
    .replace(/Bearer\s+[A-Za-z0-9._-]{8,}/gi, 'Bearer [key]')
    .trim();
}

function short(value: string, max = 200): string {
  const text = redact(value).replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

export function friendlyAiError(error: unknown, locale: UiLocale): string {
  const zh = locale === 'zh';
  if (error instanceof AiError) {
    if (error.code === 'MISSING_KEY') {
      return zh
        ? '还没有配置 AI 模型。请到「设置 → AI 模型」填入你的 API Key，或先使用离线剧本体验。'
        : 'No AI model is configured yet. Add an API key in Settings → AI models, or try the offline demo script.';
    }
    if (error.code === 'MISSING_CONFIG') {
      return zh
        ? '当前模型的接口地址或模型名还不完整，请到「设置 → AI 模型」补全。'
        : 'The selected provider is missing a base URL or model name. Complete it in Settings → AI models.';
    }
    if (error.code === 'NETWORK' || error.code === 'GATEWAY_UNAVAILABLE') {
      return zh
        ? '无法连接模型服务。若你正在浏览器直连，可能是供应商的 CORS 限制；可以在设置中填写自建网关地址，或改用 DeepSeek / OpenRouter 等支持直连的供应商。'
        : 'Could not reach the model service. Direct browser calls can be blocked by CORS; add a self-hosted gateway URL in Settings, or try a provider that allows browser requests (e.g. DeepSeek, OpenRouter).';
    }
    if (error.code === 'PARSE') {
      return zh
        ? '模型这次没有按约定格式返回内容，可以再试一次，或换一个更擅长指令遵循的模型。'
        : 'The model did not return the expected format. Try again, or switch to a model that follows instructions more reliably.';
    }
    if (error.code === 'ABORT') return zh ? '已停止生成。' : 'Generation stopped.';
    const providerMessage = error.message.toLowerCase();
    if (
      providerMessage.includes('invalid api key') ||
      providerMessage.includes('apikey not registered') ||
      providerMessage.includes('authentication_error')
    ) {
      return zh
        ? 'API Key 无效或未在平台注册。请到对应供应商控制台确认 Key 已启用、属于当前接口，或重新生成一个 Key。'
        : 'The API key is invalid or not registered on this platform. Confirm it is active and belongs to this endpoint, or generate a new key in the provider console.';
    }
    if (error.status === 401 || error.status === 403) {
      return zh
        ? 'API Key 无效、已过期或没有权限。请到「设置 → AI 模型」检查 Key 与模型名。'
        : 'The API key is invalid, expired, or lacks permission. Check your key and model name in Settings → AI models.';
    }
    if (error.status === 402) {
      return zh ? '模型账户余额不足，请先到供应商控制台充值或换一个模型。' : 'The provider account is out of credit. Top up or switch to another provider.';
    }
    if (error.status === 404) {
      return zh
        ? '接口地址或模型名不存在。请核对 Base URL 与模型名称。'
        : 'The endpoint or model was not found. Check the base URL and model name.';
    }
    if (error.status === 429) {
      return zh ? '请求太频繁，或今天的额度已经用完。稍等片刻再试。' : 'Rate limit or quota reached. Wait a moment and try again.';
    }
    if (error.status >= 500) {
      return zh
        ? `模型服务暂时不可用（${error.status}）。稍后重试，或换一个供应商。`
        : `The model service is temporarily unavailable (${error.status}). Retry shortly or switch providers.`;
    }
    if (error.status === 400) {
      return zh
        ? `模型服务拒绝了这次请求：${short(error.message)}`
        : `The provider rejected this request: ${short(error.message)}`;
    }
    return zh ? `请求失败：${short(error.message)}` : `Request failed: ${short(error.message)}`;
  }
  if (error instanceof DOMException && error.name === 'AbortError') {
    return zh ? '已停止生成。' : 'Generation stopped.';
  }
  if (error instanceof TypeError) {
    return zh
      ? '无法连接模型服务。浏览器直连可能被 CORS 拦截；请在设置中配置自建网关，或换一个支持浏览器直连的供应商。'
      : 'Could not reach the model service. The browser request may have been blocked by CORS; configure a gateway in Settings or switch providers.';
  }
  return zh ? `出了点小问题：${short(String(error))}` : `Something went wrong: ${short(String(error))}`;
}

function openAiUrl(base: string): string {
  const clean = base.trim().replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(clean)) return clean;
  if (/\/v\d+(?:[a-z0-9.]*)?(?:\/openai)?$/i.test(clean) || /\/openai$/i.test(clean)) {
    return `${clean}/chat/completions`;
  }
  return `${clean}/v1/chat/completions`;
}

function anthropicUrl(base: string): string {
  const clean = base.trim().replace(/\/+$/, '');
  if (/\/messages$/i.test(clean)) return clean;
  if (/\/v1$/i.test(clean)) return `${clean}/messages`;
  return `${clean}/v1/messages`;
}

/** Anthropic requires the first turn to be the user's and roles to alternate. */
function anthropicMessages(messages: ChatTurn[]): ChatTurn[] {
  const cleaned = messages.filter((message) => message.content.trim().length > 0);
  if (cleaned[0]?.role === 'assistant') {
    cleaned.unshift({ role: 'user', content: 'The scene is just beginning. Please greet me in character.' });
  }
  const merged: ChatTurn[] = [];
  for (const message of cleaned) {
    const last = merged[merged.length - 1];
    if (last && last.role === message.role) last.content += `\n\n${message.content}`;
    else merged.push({ ...message });
  }
  return merged;
}

async function extractError(response: Response): Promise<AiError> {
  let raw = '';
  try {
    raw = await response.text();
  } catch {
    // ignore body read failure
  }
  let message = raw.slice(0, 400);
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const nested = parsed.error as Record<string, unknown> | string | undefined;
    if (typeof nested === 'string') message = nested;
    else if (nested && typeof nested === 'object' && 'message' in nested && typeof nested.message === 'string') message = nested.message;
    else if (typeof parsed.message === 'string') message = parsed.message;
    else if (typeof parsed.detail === 'string') message = parsed.detail;
  } catch {
    // keep raw
  }
  const code = response.status === 401 ? 'AUTH' : response.status === 429 ? 'RATE_LIMIT' : 'HTTP';
  return new AiError(short(message) || `HTTP ${response.status}`, response.status, code);
}

type ParseMode = 'gateway' | 'openai' | 'anthropic';

function extractDelta(mode: ParseMode, payload: Record<string, unknown>): string | null {
  if (payload.error) {
    const err = payload.error;
    const message = typeof err === 'string' ? err : ((err as { message?: string }).message ?? 'Stream error');
    throw new AiError(short(message), 0, 'STREAM');
  }
  if (mode === 'gateway') {
    return typeof payload.delta === 'string' ? payload.delta : null;
  }
  if (mode === 'anthropic') {
    if (payload.type === 'content_block_delta') {
      const delta = payload.delta as { type?: string; text?: string } | undefined;
      return typeof delta?.text === 'string' ? delta.text : null;
    }
    if (payload.type === 'error') {
      const error = payload.error as { message?: string } | undefined;
      throw new AiError(short(error?.message ?? 'Provider stream error'), 0, 'STREAM');
    }
    return null;
  }
  const choices = payload.choices as Array<{ delta?: { content?: unknown }; message?: { content?: unknown } }> | undefined;
  const content = choices?.[0]?.delta?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((part) => (typeof part === 'object' && part && 'text' in part ? String((part as { text?: string }).text ?? '') : '')).join('');
  }
  return null;
}

async function consumeSse(
  response: Response,
  mode: ParseMode,
  onDelta?: (delta: string) => void,
): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) throw new AiError('The response has no readable body.', 0, 'EMPTY');
  const decoder = new TextDecoder();
  let buffer = '';
  let full = '';
  const handleEvent = (rawEvent: string) => {
    const lines = rawEvent.split('\n');
    const dataParts: string[] = [];
    for (const line of lines) {
      if (line.startsWith('data:')) dataParts.push(line.slice(5).trimStart());
    }
    if (!dataParts.length) return;
    const data = dataParts.join('\n').trim();
    if (!data || data === '[DONE]') return;
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(data) as Record<string, unknown>;
    } catch {
      return;
    }
    const delta = extractDelta(mode, payload);
    if (delta) {
      full += delta;
      onDelta?.(delta);
    }
  };
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      let boundary = buffer.indexOf('\n\n');
      while (boundary !== -1) {
        const event = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + 2);
        handleEvent(event);
        boundary = buffer.indexOf('\n\n');
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) handleEvent(buffer);
  } finally {
    try {
      await reader.cancel();
    } catch {
      // already closed
    }
  }
  return full;
}

function readTextFromJson(mode: ParseMode, data: Record<string, unknown>): string {
  if (mode === 'gateway') {
    if (typeof data.text === 'string') return data.text;
    if (data.error) {
      const error = data.error as { message?: string } | string;
      throw new AiError(short(typeof error === 'string' ? error : error.message ?? 'Unknown error'), 0, 'STREAM');
    }
    return '';
  }
  if (mode === 'anthropic') {
    const content = data.content as Array<{ type?: string; text?: string }> | undefined;
    return (content ?? []).filter((block) => block.type === 'text').map((block) => block.text ?? '').join('');
  }
  const choices = data.choices as Array<{ message?: { content?: unknown } }> | undefined;
  const content = choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (typeof part === 'object' && part && 'text' in part ? String((part as { text?: string }).text ?? '') : ''))
      .join('');
  }
  return '';
}

async function runChat(args: RunArgs & { stream: boolean; onDelta?: (delta: string) => void }): Promise<string> {
  const { settings, system, messages, temperature, maxTokens, signal, stream, onDelta } = args;
  const conn = getActiveConnection({ settings });
  const { provider } = conn;
  if (provider.requiresKey && !conn.apiKey) throw new AiError('Missing API key', 0, 'MISSING_KEY');
  if (!conn.model || !conn.baseUrl) throw new AiError('Missing base URL or model', 0, 'MISSING_CONFIG');
  const cleanMessages: ChatTurn[] = messages
    .filter((message) => message.content.trim().length > 0)
    .map((message) => ({ role: message.role, content: message.content }));
  if (!cleanMessages.length) throw new AiError('No messages to send.', 0, 'EMPTY');

  const gatewayBase = await ensureGateway(settings);
  const useGateway = gatewayBase !== null;
  const isAnthropic = provider.kind === 'anthropic';
  const mode: ParseMode = useGateway ? 'gateway' : isAnthropic ? 'anthropic' : 'openai';
  const anthMessages = isAnthropic ? anthropicMessages(cleanMessages) : cleanMessages;

  let response: Response;
  try {
    if (useGateway) {
      const body: Record<string, unknown> = {
        providerId: conn.providerId,
        apiKey: conn.apiKey,
        model: conn.model,
        baseUrl: conn.baseUrl,
        messages: anthMessages,
        stream,
      };
      if (system) body.system = system;
      if (temperature !== undefined) body.temperature = temperature;
      if (maxTokens !== undefined) body.maxTokens = maxTokens;
      response = await fetch(`${gatewayBase}/api/ai/chat`, {
        method: 'POST',
        headers: gatewayHeaders(settings),
        body: JSON.stringify(body),
        signal,
      });
    } else if (isAnthropic) {
      const body: Record<string, unknown> = {
        model: conn.model,
        max_tokens: maxTokens ?? 900,
        messages: anthMessages,
        stream,
      };
      if (system) body.system = system;
      if (temperature !== undefined) body.temperature = temperature;
      response = await fetch(anthropicUrl(conn.baseUrl), {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': conn.apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify(body),
        signal,
      });
    } else {
      const fullMessages: Array<{ role: string; content: string }> = system
        ? [{ role: 'system', content: system }, ...cleanMessages]
        : cleanMessages;
      const body: Record<string, unknown> = { model: conn.model, messages: fullMessages, stream };
      const isReasoningModel = /^o\d/i.test(conn.model);
      if (temperature !== undefined && !isReasoningModel) body.temperature = temperature;
      if (maxTokens !== undefined) {
        if (isReasoningModel) body.max_completion_tokens = maxTokens;
        else body.max_tokens = maxTokens;
      }
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (conn.apiKey) headers.Authorization = `Bearer ${conn.apiKey}`;
      if (provider.id === 'openrouter') {
        headers['HTTP-Referer'] = 'https://github.com/mpypentakill-cloud/lingoloom';
        headers['X-Title'] = 'LingoLoom';
      }
      response = await fetch(openAiUrl(conn.baseUrl), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal,
      });
    }
  } catch (error) {
    if ((error as DOMException)?.name === 'AbortError') throw new AiError('Aborted', 0, 'ABORT');
    if (error instanceof AiError) throw error;
    throw new AiError('Network request failed', 0, 'NETWORK');
  }

  if (!response.ok) throw await extractError(response);

  if (stream) {
    if (!response.body) throw new AiError('The response has no stream.', 0, 'EMPTY');
    const text = await consumeSse(response, mode, onDelta);
    // Some gateways/providers occasionally return an empty stream with 200; surface it.
    if (!text.trim()) {
      // A non-SSE JSON body may still be present in a misbehaving proxy; the reader consumed it.
      throw new AiError('The provider returned an empty reply.', 0, 'EMPTY');
    }
    return text;
  }

  let data: Record<string, unknown>;
  try {
    data = (await response.json()) as Record<string, unknown>;
  } catch {
    throw new AiError('The provider returned an unreadable response.', 0, 'PARSE');
  }
  return readTextFromJson(mode, data);
}

export async function streamChat(args: StreamArgs): Promise<string> {
  return runChat({ ...args, stream: true });
}

export async function completeChat(args: RunArgs): Promise<string> {
  return runChat({ ...args, stream: false });
}

export async function testConnection(settings: AppSettings, signal?: AbortSignal): Promise<string> {
  await ensureGateway(settings, true);
  const text = await completeChat({
    settings,
    system: 'You are a connectivity check. Follow the instruction exactly.',
    messages: [{ role: 'user', content: 'Reply with the single word OK.' }],
    temperature: 0,
    maxTokens: 12,
    signal,
  });
  return text.trim() || 'OK';
}

/* ------------------------------------------------------------------ */
/* JSON helpers                                                        */
/* ------------------------------------------------------------------ */

export function parseJsonObject<T = Record<string, unknown>>(text: string): T {
  let clean = text.trim();
  clean = clean.replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  const start = clean.indexOf('{');
  const end = clean.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) throw new AiError('No JSON object found in response', 0, 'PARSE');
  const slice = clean.slice(start, end + 1);
  try {
    return JSON.parse(slice) as T;
  } catch {
    // Fall back to extracting the first balanced object.
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let index = start; index <= end; index += 1) {
      const char = clean[index];
      if (inString) {
        if (escaped) escaped = false;
        else if (char === '\\') escaped = true;
        else if (char === '"') inString = false;
        continue;
      }
      if (char === '"') inString = true;
      else if (char === '{') depth += 1;
      else if (char === '}') {
        depth -= 1;
        if (depth === 0) {
          try {
            return JSON.parse(clean.slice(start, index + 1)) as T;
          } catch {
            break;
          }
        }
      }
    }
    throw new AiError('The provider returned malformed JSON', 0, 'PARSE');
  }
}

function asString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function asLocalized(value: string, uiLocale: UiLocale): LocalizedText {
  return { zh: value, en: value };
}

const VALID_CATEGORIES = new Set(['grammar', 'vocabulary', 'register', 'spelling', 'pronunciation', 'naturalness']);

export interface TurnAnalysis {
  corrections: AnalyzedCorrection[];
  chunks: AnalyzedChunk[];
  completedTaskIds: string[];
  praise: string;
}

export interface AnalyzedCorrection {
  wrong: string;
  correct: string;
  explanation: string;
  category: 'grammar' | 'vocabulary' | 'register' | 'spelling' | 'pronunciation' | 'naturalness';
}

export interface AnalyzedChunk {
  text: string;
  meaning: string;
  example?: string;
}

export async function analyzeLearnerTurn(args: {
  settings: AppSettings;
  scenario: Scenario;
  language: LanguageDef;
  uiLocale: UiLocale;
  level: string;
  accentId: string;
  emotion: EmotionDef;
  messages: ChatMessage[];
  latestUserText: string;
  completedTaskIds: string[];
  signal?: AbortSignal;
}): Promise<TurnAnalysis> {
  const { settings, scenario, language, uiLocale, level, accentId, emotion, messages, latestUserText, completedTaskIds, signal } = args;
  const raw = await completeChat({
    settings,
    system: buildCoachSystem({ scenario, language, uiLocale, level, accentId, emotion }),
    messages: [
      {
        role: 'user',
        content: buildCoachUser({ scenario, messages, latestUserText, completedTaskIds, uiLocale, language }),
      },
    ],
    temperature: 0.15,
    // Reasoning models on free/open gateways can spend several hundred tokens
    // before emitting the JSON object. A higher cap keeps the coach result
    // usable without changing the prompt for providers that do not reason.
    maxTokens: 1600,
    signal,
  });
  const parsed = parseJsonObject<Record<string, unknown>>(raw);
  const taskIds = new Set(scenario.tasks.map((task) => task.id));
  const corrections: AnalyzedCorrection[] = [];
  if (Array.isArray(parsed.corrections)) {
    for (const item of parsed.corrections.slice(0, 3)) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const wrong = asString(row.wrong);
      const correct = asString(row.correct);
      const explanation = asString(row.explanation);
      if (!wrong || !correct || !explanation) continue;
      const category = asString(row.category);
      corrections.push({
        wrong,
        correct,
        explanation,
        category: VALID_CATEGORIES.has(category) ? (category as AnalyzedCorrection['category']) : 'naturalness',
      });
    }
  }
  const chunks: AnalyzedChunk[] = [];
  if (Array.isArray(parsed.chunks)) {
    for (const item of parsed.chunks.slice(0, 3)) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const text = asString(row.text);
      const meaning = asString(row.meaning);
      if (!text || !meaning) continue;
      chunks.push({ text, meaning, example: asString(row.example) || undefined });
    }
  }
  const completed = Array.isArray(parsed.completedTaskIds)
    ? parsed.completedTaskIds.map((id) => asString(id)).filter((id) => taskIds.has(id))
    : [];
  return { corrections, chunks, completedTaskIds: completed, praise: asString(parsed.praise) };
}

export interface SessionInsight {
  headline: LocalizedText;
  note: LocalizedText;
  strengths: string[];
  focus: string[];
}

export async function generateSessionInsight(args: {
  settings: AppSettings;
  scenario: Scenario;
  language: LanguageDef;
  uiLocale: UiLocale;
  messages: ChatMessage[];
  corrections: Array<{ wrong: string; correct: string; explanation: string }>;
  tasks: Array<{ label: string; done: boolean }>;
  turns: number;
  signal?: AbortSignal;
}): Promise<SessionInsight> {
  const { settings, scenario, language, uiLocale, messages, corrections, tasks, turns, signal } = args;
  const raw = await completeChat({
    settings,
    system: buildSummarySystem({ scenario, language, uiLocale }),
    messages: [
      {
        role: 'user',
        content: buildSummaryUser({ scenario, messages, corrections, tasks, turns, uiLocale }),
      },
    ],
    temperature: 0.4,
    maxTokens: 500,
    signal,
  });
  const parsed = parseJsonObject<Record<string, unknown>>(raw);
  const headline = asString(parsed.headline);
  const note = asString(parsed.note);
  if (!headline && !note) throw new AiError('The coach summary was empty', 0, 'PARSE');
  const arr = (value: unknown): string[] =>
    Array.isArray(value) ? value.map((item) => asString(item)).filter(Boolean).slice(0, 3) : [];
  return {
    headline: asLocalized(headline || (uiLocale === 'zh' ? '这一场，你开口了。' : 'You opened the door.'), uiLocale),
    note: asLocalized(note, uiLocale),
    strengths: arr(parsed.strengths),
    focus: arr(parsed.focus),
  };
}

export interface TranslationResult {
  translation: string;
  alternatives: Array<{ label: string; text: string; note: string }>;
  notes: string[];
  chunks: AnalyzedChunk[];
}

export async function translateText(args: {
  settings: AppSettings;
  text: string;
  sourceName: string;
  targetName: string;
  uiLocale: UiLocale;
  signal?: AbortSignal;
}): Promise<TranslationResult> {
  const { settings, text, sourceName, targetName, uiLocale, signal } = args;
  const raw = await completeChat({
    settings,
    system: buildTranslateSystem({ sourceName, targetName, uiLocale }),
    messages: [
      {
        role: 'user',
        content: `Source language: ${sourceName}\nTarget language: ${targetName}\nText to translate:\n${text}`,
      },
    ],
    temperature: 0.35,
    maxTokens: 900,
    signal,
  });
  const parsed = parseJsonObject<Record<string, unknown>>(raw);
  const translation = asString(parsed.translation);
  if (!translation) throw new AiError('The translation was empty', 0, 'PARSE');
  const alternatives: TranslationResult['alternatives'] = [];
  if (Array.isArray(parsed.alternatives)) {
    for (const item of parsed.alternatives.slice(0, 3)) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const altText = asString(row.text);
      if (!altText) continue;
      alternatives.push({ label: asString(row.label), text: altText, note: asString(row.note) });
    }
  }
  const notes = Array.isArray(parsed.notes) ? parsed.notes.map((item) => asString(item)).filter(Boolean).slice(0, 4) : [];
  const chunks: AnalyzedChunk[] = [];
  if (Array.isArray(parsed.chunks)) {
    for (const item of parsed.chunks.slice(0, 3)) {
      if (!item || typeof item !== 'object') continue;
      const row = item as Record<string, unknown>;
      const chunkText = asString(row.text);
      const meaning = asString(row.meaning);
      if (!chunkText || !meaning) continue;
      chunks.push({ text: chunkText, meaning, example: asString(row.example) || undefined });
    }
  }
  return { translation, alternatives, notes, chunks };
}

export async function explainInContext(args: {
  settings: AppSettings;
  word: string;
  line: string;
  languageName: string;
  uiLocale: UiLocale;
  signal?: AbortSignal;
}): Promise<string> {
  const { settings, word, line, languageName, uiLocale, signal } = args;
  const text = await completeChat({
    settings,
    system: 'You are a concise, insightful language coach. Write plain prose only; no headings or lists.',
    messages: [
      {
        role: 'user',
        content: buildContextExplanationUser({ word, line, languageName, uiLocale }),
      },
    ],
    temperature: 0.35,
    maxTokens: 280,
    signal,
  });
  return text.trim();
}

/* ------------------------------------------------------------------ */
/* Prompt helpers for the conversation page                            */
/* ------------------------------------------------------------------ */

export function roleplaySystemFor(args: {
  scenario: Scenario;
  languageCode: Scenario['language'];
  accentId: string;
  emotion: EmotionDef;
  level: string;
  uiLocale: UiLocale;
  correctionStyle: 'gentle' | 'direct';
}): string {
  const language = getLanguage(args.languageCode);
  const accent = getAccent(language.code, args.accentId);
  return buildRoleplaySystem({
    scenario: args.scenario,
    language,
    emotion: args.emotion,
    accentId: accent.id,
    level: args.level,
    uiLocale: args.uiLocale,
    correctionStyle: args.correctionStyle,
  });
}

export function scenarioTitle(scenario: Scenario, uiLocale: UiLocale): string {
  return loc(scenario.title, uiLocale);
}

export function emotionFor(id: string): EmotionDef {
  return EMOTION_MAP[id as keyof typeof EMOTION_MAP] ?? EMOTION_MAP.warm;
}
