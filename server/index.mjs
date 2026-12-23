#!/usr/bin/env node
/**
 * LingoLoom (语织) gateway — a small, stateless, BYOK proxy.
 *
 *   node server/index.mjs
 *
 * Responsibilities
 *   - POST /api/ai/chat     OpenAI-compatible + native Anthropic chat, with
 *                           normalized SSE (`data: {"delta":"..."}` / `[DONE]`)
 *                           or a `{ text, model, usage? }` JSON response.
 *   - POST /api/tts         edge-tts / gTTS / espeak-ng via server/tts_worker.py.
 *   - GET  /api/dictionary  dictionaryapi.dev + Wiktionary, normalized.
 *   - GET  /api/health      public health check (works without `dist/`).
 *   - static `dist/` + SPA fallback.
 *
 * Security posture
 *   - API keys travel in memory only: never logged, persisted or echoed.
 *   - `baseUrl` overrides are limited to known provider hosts (see
 *     `resolveAiBaseUrl`); `ALLOW_CUSTOM_AI_HOSTS=1` / `EXTRA_AI_HOSTS` widen it.
 *   - Optional `GATEWAY_TOKEN` guards /api/ai/* and /api/tts.
 *
 * See docs/GATEWAY_CONTRACT.md for the wire contract and server/README.md for
 * operator notes.
 */
import express from 'express';
import { spawn } from 'node:child_process';
import { createHash, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_PROVIDER_ID,
  KNOWN_AI_HOSTS,
  LOCAL_AI_ORIGINS,
  PROVIDER_MAP,
  PROVIDERS,
  getProvider,
} from './providers.mjs';

const __filename = fileURLToPath(import.meta.url);
const SERVER_DIR = path.dirname(__filename);
const REPO_ROOT = path.resolve(SERVER_DIR, '..');

export const SERVICE = 'lingoloom-gateway';
export const VERSION = '0.1.0';

export const TTS_PROVIDERS = ['edge', 'gtts', 'espeak'];
export const DICTIONARY_SOURCES = ['dictionaryapi', 'wiktionary'];

const TTS_TEXT_MAX = 1800;
const AI_TIMEOUT_MS = 120_000;
const DICTIONARY_TIMEOUT_MS = 12_000;
const TTS_TIMEOUT_MS = 60_000;
const UPSTREAM_ERROR_MAX = 600;
const DICT_WORD_MAX = 80;
const DICT_LANG_RE = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})?$/;
const DICTIONARY_USER_AGENT = 'LingoLoom/0.1 (https://github.com/mpypentakill-cloud/lingoloom)';
const DEFAULT_EDGE_VOICE = 'en-US-AvaMultilingualNeural';

/* -------------------------------------------------------------------------- */
/* Config                                                                     */
/* -------------------------------------------------------------------------- */

function parsePort(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 65535 ? n : fallback;
}

/**
 * `EXTRA_AI_HOSTS` accepts comma-separated hostnames (`example.com`) or
 * `host:port` / full origins (`http://127.0.0.1:11434`). Entries are matched
 * against both the URL hostname and host (which includes a non-default port).
 */
export function parseExtraHosts(raw) {
  const hosts = new Set();
  for (const piece of String(raw || '').split(',')) {
    const entry = piece.trim().toLowerCase();
    if (!entry) continue;
    hosts.add(entry);
    try {
      const url = new URL(entry.includes('://') ? entry : `http://${entry}`);
      hosts.add(url.host.toLowerCase());
      // A bare hostname without an explicit port also allows any port; a
      // `host:port` entry only allows that exact host:port pair.
      if (!url.port) hosts.add(url.hostname.toLowerCase().replace(/^\[|\]$/g, ''));
    } catch {
      /* keep the raw entry; it just will not match a parsed URL */
    }
  }
  return hosts;
}

/** Read runtime configuration from environment variables. */
export function readConfig(env = process.env) {
  const pythonCandidates = [];
  for (const candidate of [env.PYTHON_BIN, env.EDGE_TTS_PYTHON, 'python3', 'python', 'py']) {
    const value = typeof candidate === 'string' ? candidate.trim() : '';
    if (value && !pythonCandidates.includes(value)) pythonCandidates.push(value);
  }
  const distDir = env.DIST_DIR ? path.resolve(String(env.DIST_DIR)) : path.join(REPO_ROOT, 'dist');
  return {
    port: parsePort(env.PORT, 8787),
    host: env.HOST && String(env.HOST).trim() ? String(env.HOST).trim() : '0.0.0.0',
    gatewayToken: typeof env.GATEWAY_TOKEN === 'string' ? env.GATEWAY_TOKEN : '',
    allowCustomAiHosts: env.ALLOW_CUSTOM_AI_HOSTS === '1' || env.ALLOW_CUSTOM_AI_HOSTS === 'true',
    extraHosts: parseExtraHosts(env.EXTRA_AI_HOSTS),
    pythonCandidates,
    distDir,
    workerPath: path.join(SERVER_DIR, 'tts_worker.py'),
    // Operator overrides (mirrors / offline tests). Defaults are the public
    // endpoints required by the contract.
    dictionaryApiBase: String(env.DICTIONARYAPI_BASE_URL || 'https://api.dictionaryapi.dev').replace(/\/+$/, ''),
    wiktionaryBase: String(env.WIKTIONARY_BASE_URL || 'https://en.wiktionary.org').replace(/\/+$/, ''),
  };
}

/* -------------------------------------------------------------------------- */
/* Small shared helpers                                                       */
/* -------------------------------------------------------------------------- */

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function apiError(res, status, message, extra) {
  return res.status(status).json({ error: { message, ...(extra || {}) } });
}

function redactSecrets(message, secrets) {
  let out = String(message ?? '');
  for (const secret of secrets || []) {
    if (typeof secret === 'string' && secret.length >= 4) out = out.split(secret).join('[redacted]');
  }
  // Best-effort defence in depth: common bearer / `sk-...` shapes.
  out = out.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[redacted]');
  out = out.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, 'Bearer [redacted]');
  return out;
}

function sanitizeUpstreamMessage(message, secrets) {
  let out = redactSecrets(message, secrets).replace(/\s+/g, ' ').trim();
  if (out.length > UPSTREAM_ERROR_MAX) out = `${out.slice(0, UPSTREAM_ERROR_MAX)}…`;
  return out;
}

function describeFetchError(err) {
  if (!err) return 'network error';
  const cause = err.cause;
  const code = (cause && cause.code) || err.code || '';
  const msg = (cause && cause.message) || err.message || String(err);
  return code && !String(msg).includes(code) ? `${msg} (${code})` : String(msg);
}

/* -------------------------------------------------------------------------- */
/* AI base URL allowlist + chat URL building                                  */
/* -------------------------------------------------------------------------- */

/**
 * Validate a `baseUrl` for an upstream AI request.
 *
 * Allowed by default:
 *   - hostnames of the built-in remote providers (see providers.mjs),
 *   - the exact origins of the built-in local providers (Ollama :11434,
 *     LM Studio :1234), so those keep working without an opt-in,
 *   - hostnames / host:port pairs in EXTRA_AI_HOSTS.
 * Everything else (arbitrary localhost ports, LAN / metadata IPs, unknown
 * domains) requires ALLOW_CUSTOM_AI_HOSTS=1.
 *
 * Always rejected: non-http(s) schemes, URLs with embedded credentials,
 * fragments, malformed URLs.
 */
export function resolveAiBaseUrl(rawBaseUrl, config) {
  let url;
  try {
    url = new URL(String(rawBaseUrl));
  } catch {
    return { error: 'Invalid baseUrl: not a valid URL.' };
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    return { error: 'Invalid baseUrl: only http:// and https:// URLs are supported.' };
  }
  if (url.username || url.password) {
    return { error: 'Invalid baseUrl: credentials embedded in the URL are not allowed.' };
  }
  if (url.hash) {
    return { error: 'Invalid baseUrl: URL fragments are not allowed.' };
  }
  if (!url.hostname || url.hostname.length > 253) {
    return { error: 'Invalid baseUrl: invalid hostname.' };
  }
  if (config.allowCustomAiHosts) return { url };

  const hostname = url.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  const host = url.host.toLowerCase();
  if (config.extraHosts && (config.extraHosts.has(hostname) || config.extraHosts.has(host))) return { url };
  if (KNOWN_AI_HOSTS.has(hostname)) return { url };
  if (LOCAL_AI_ORIGINS.has(url.origin.toLowerCase())) return { url };

  return {
    error:
      `baseUrl host "${hostname}" is not allowed. Use a built-in provider host, add the host to EXTRA_AI_HOSTS, ` +
      'or set ALLOW_CUSTOM_AI_HOSTS=1 to allow custom / local endpoints.',
  };
}

const VERSION_SEGMENT_RE = /(?:^|\/)v\d+[a-z0-9.-]*(?:\/|$)/i;

/** Build the OpenAI-compatible chat completions URL from a provider base. */
export function buildOpenAiChatUrl(baseUrl) {
  const url = new URL(String(baseUrl));
  let pathname = url.pathname.replace(/\/+$/, '');
  if (/\/chat\/completions$/i.test(pathname)) {
    url.pathname = pathname;
  } else if (VERSION_SEGMENT_RE.test(pathname)) {
    url.pathname = `${pathname}/chat/completions`;
  } else {
    url.pathname = `${pathname}/v1/chat/completions`;
  }
  return url;
}

/** Build the native Anthropic messages URL from a provider base. */
export function buildAnthropicMessagesUrl(baseUrl) {
  const url = new URL(String(baseUrl));
  const pathname = url.pathname.replace(/\/+$/, '');
  if (/\/messages$/i.test(pathname)) {
    url.pathname = pathname;
  } else if (/\/v1$/i.test(pathname)) {
    url.pathname = `${pathname}/messages`;
  } else {
    url.pathname = `${pathname}/v1/messages`;
  }
  return url;
}

/* -------------------------------------------------------------------------- */
/* AI request planning + upstream payload helpers                             */
/* -------------------------------------------------------------------------- */

function validateAiMessages(rawMessages) {
  if (!Array.isArray(rawMessages) || rawMessages.length === 0) {
    return { error: 'messages must be a non-empty array.' };
  }
  if (rawMessages.length > 500) {
    return { error: 'messages contains too many items (max 500).' };
  }
  const messages = [];
  let totalChars = 0;
  for (const raw of rawMessages) {
    if (!isPlainObject(raw)) return { error: 'Each message must be an object with role and content.' };
    const { role, content } = raw;
    if (role !== 'user' && role !== 'assistant' && role !== 'system') {
      return { error: 'Message role must be "user", "assistant" or "system".' };
    }
    if (typeof content === 'string') {
      totalChars += content.length;
    } else if (Array.isArray(content) && content.length > 0) {
      for (const part of content) {
        if (!isPlainObject(part) || typeof part.type !== 'string') {
          return { error: 'Message content parts must be objects with a string "type".' };
        }
        if (typeof part.text === 'string') totalChars += part.text.length;
      }
    } else {
      return { error: 'Message content must be a string or a non-empty array of content parts.' };
    }
    messages.push({ role, content });
  }
  if (totalChars > 1_500_000) return { error: 'Conversation is too large.' };
  return { messages };
}

/**
 * Validate a /api/ai/chat body and turn it into an upstream request plan.
 * Never includes the API key in any returned error message.
 */
export function planAiRequest(body, config) {
  if (!isPlainObject(body)) return { error: 'Request body must be a JSON object.' };

  if (body.providerId !== undefined && body.providerId !== null && typeof body.providerId !== 'string') {
    return { error: 'providerId must be a string.' };
  }
  const providerId = typeof body.providerId === 'string' && body.providerId.trim() ? body.providerId.trim() : DEFAULT_PROVIDER_ID;
  if (providerId.length > 64) return { error: 'providerId is too long.' };
  const provider = getProvider(providerId);
  if (!provider) {
    return { error: `Unknown providerId "${providerId.slice(0, 64)}". Supported: ${PROVIDERS.map((p) => p.id).join(', ')}.` };
  }

  let apiKey = '';
  if (body.apiKey !== undefined && body.apiKey !== null) {
    if (typeof body.apiKey !== 'string') return { error: 'apiKey must be a string.' };
    apiKey = body.apiKey.trim();
  }
  if (apiKey.length > 8192) return { error: 'apiKey is too long.' };
  if (/[\r\n\0]/.test(apiKey)) return { error: 'apiKey contains invalid characters.' };
  if (provider.requiresKey && !apiKey) {
    return { error: `API key is required for provider "${provider.id}".` };
  }

  let model = '';
  if (body.model !== undefined && body.model !== null) {
    if (typeof body.model !== 'string') return { error: 'model must be a string.' };
    model = body.model.trim();
  }
  if (!model) model = provider.defaultModel || '';
  if (!model) return { error: 'model is required.' };
  if (model.length > 200 || /[\u0000-\u001f\u007f]/.test(model)) return { error: 'model is invalid.' };

  let baseUrl = '';
  if (body.baseUrl !== undefined && body.baseUrl !== null) {
    if (typeof body.baseUrl !== 'string') return { error: 'baseUrl must be a string.' };
    baseUrl = body.baseUrl.trim();
  }
  if (!baseUrl) baseUrl = provider.baseUrl || '';
  if (!baseUrl) return { error: `baseUrl is required for provider "${provider.id}".` };
  if (baseUrl.length > 2048) return { error: 'baseUrl is too long.' };
  const baseCheck = resolveAiBaseUrl(baseUrl, config);
  if (baseCheck.error) return { error: baseCheck.error };

  let system = '';
  if (body.system !== undefined && body.system !== null) {
    if (typeof body.system !== 'string') return { error: 'system must be a string.' };
    system = body.system;
  }

  const messagesCheck = validateAiMessages(body.messages);
  if (messagesCheck.error) return { error: messagesCheck.error };
  const messages = messagesCheck.messages;

  const stream = body.stream === true;

  let temperature;
  if (body.temperature !== undefined && body.temperature !== null) {
    if (typeof body.temperature !== 'number' || !Number.isFinite(body.temperature)) {
      return { error: 'temperature must be a finite number.' };
    }
    if (body.temperature < 0 || body.temperature > 2) {
      return { error: 'temperature must be between 0 and 2.' };
    }
    temperature = body.temperature;
  }

  let maxTokens;
  const rawMaxTokens = body.maxTokens !== undefined ? body.maxTokens : body.max_tokens;
  if (rawMaxTokens !== undefined && rawMaxTokens !== null) {
    if (typeof rawMaxTokens !== 'number' || !Number.isInteger(rawMaxTokens) || rawMaxTokens < 1 || rawMaxTokens > 200_000) {
      return { error: 'maxTokens must be an integer between 1 and 200000.' };
    }
    maxTokens = rawMaxTokens;
  }

  const kind = provider.kind === 'anthropic' ? 'anthropic' : 'openai';
  if (kind === 'anthropic' && !messages.some((message) => message.role !== 'system')) {
    return { error: 'At least one user or assistant message is required.' };
  }

  const { url, headers, body: upstreamBody } = buildUpstreamRequest(kind, provider, baseCheck.url, {
    model,
    apiKey,
    system,
    messages,
    stream,
    temperature,
    maxTokens,
  });

  return { provider, kind, apiKey, model, stream, url, headers, body: upstreamBody };
}

function buildUpstreamRequest(kind, provider, baseUrl, options) {
  const { model, apiKey, system, messages, stream, temperature, maxTokens } = options;

  if (kind === 'anthropic') {
    const systemParts = [];
    if (system) systemParts.push(system);
    const chatMessages = [];
    for (const message of messages) {
      if (message.role === 'system') {
        if (typeof message.content === 'string' && message.content) systemParts.push(message.content);
        continue;
      }
      chatMessages.push({ role: message.role, content: message.content });
    }
    const body = { model, max_tokens: maxTokens ?? 700, messages: chatMessages, stream };
    if (systemParts.length) body.system = systemParts.join('\n\n');
    if (temperature !== undefined) body.temperature = temperature;
    return {
      url: buildAnthropicMessagesUrl(baseUrl),
      headers: {
        'content-type': 'application/json',
        accept: stream ? 'text/event-stream' : 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'user-agent': 'LingoLoom/0.1',
      },
      body,
    };
  }

  const chatMessages = [];
  if (system) chatMessages.push({ role: 'system', content: system });
  for (const message of messages) chatMessages.push({ role: message.role, content: message.content });
  const body = { model, messages: chatMessages, stream };
  // Mirror the browser client: OpenAI's o-series reasoning models take
  // `max_completion_tokens` and reject `max_tokens` / a custom temperature.
  const isReasoningModel = provider.id === 'openai' && /^o\d/i.test(model);
  if (temperature !== undefined && !isReasoningModel) body.temperature = temperature;
  if (maxTokens !== undefined) {
    if (isReasoningModel) body.max_completion_tokens = maxTokens;
    else body.max_tokens = maxTokens;
  }
  const url = buildOpenAiChatUrl(baseUrl);
  const headers = {
    'content-type': 'application/json',
    accept: stream ? 'text/event-stream' : 'application/json',
    'user-agent': 'LingoLoom/0.1',
  };
  if (apiKey) headers.authorization = `Bearer ${apiKey}`;
  if (provider.id === 'openrouter' || url.hostname === 'openrouter.ai') headers['x-title'] = 'LingoLoom';
  return { url, headers, body };
}

/* -------------------------------------------------------------------------- */
/* Upstream response parsing                                                  */
/* -------------------------------------------------------------------------- */

/** Extract the message from an OpenAI / Anthropic style error payload. */
export function extractUpstreamErrorMessage(payload) {
  if (payload === null || payload === undefined) return '';
  if (typeof payload === 'string') return payload;
  if (typeof payload !== 'object') return '';
  const err = payload.error;
  if (typeof err === 'string') return err;
  if (err && typeof err === 'object') {
    if (typeof err.message === 'string' && err.message) return err.message;
    if (typeof err.type === 'string' && err.type) return err.type;
  }
  if (typeof payload.message === 'string' && payload.message) return payload.message;
  if (typeof payload.detail === 'string' && payload.detail) return payload.detail;
  return '';
}

function extractTextFromContent(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    let text = '';
    for (const part of content) {
      if (typeof part === 'string') {
        text += part;
      } else if (isPlainObject(part) && typeof part.text === 'string') {
        if (part.type === undefined || part.type === 'text' || part.type === 'output_text') text += part.text;
      }
    }
    return text;
  }
  return '';
}

/** Extract the complete assistant text from a non-streaming response body. */
export function extractFullText(payload, kind) {
  if (!isPlainObject(payload)) return null;
  if (kind === 'anthropic') {
    if (!Array.isArray(payload.content)) return null;
    return payload.content
      .filter((block) => isPlainObject(block) && block.type === 'text' && typeof block.text === 'string')
      .map((block) => block.text)
      .join('');
  }
  if (!Array.isArray(payload.choices) || payload.choices.length === 0) return null;
  const choice = payload.choices[0];
  if (!isPlainObject(choice)) return null;
  if (isPlainObject(choice.message)) return extractTextFromContent(choice.message.content);
  if (typeof choice.text === 'string') return choice.text;
  return null;
}

/** Text delta from one OpenAI-compatible stream event (reasoning fields ignored). */
export function extractOpenAiStreamDelta(payload) {
  if (!isPlainObject(payload)) return '';
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : undefined;
  if (!isPlainObject(choice)) return '';
  if (isPlainObject(choice.delta) && choice.delta.content !== undefined) {
    return extractTextFromContent(choice.delta.content);
  }
  // A few gateways ignore `stream` and send a full `message` in each event.
  if (isPlainObject(choice.message)) return extractTextFromContent(choice.message.content);
  return '';
}

/** Text delta from one Anthropic stream event (thinking / signature ignored). */
export function extractAnthropicStreamDelta(payload) {
  if (!isPlainObject(payload)) return '';
  if (payload.type === 'content_block_delta' && isPlainObject(payload.delta)) {
    const deltaType = payload.delta.type;
    if (deltaType === 'thinking_delta' || deltaType === 'signature_delta') return '';
    if (typeof payload.delta.text === 'string') return payload.delta.text;
    return '';
  }
  if (payload.type === 'content_block_start' && isPlainObject(payload.content_block)) {
    if (payload.content_block.type === 'text' && typeof payload.content_block.text === 'string') {
      return payload.content_block.text;
    }
  }
  return '';
}

/* -------------------------------------------------------------------------- */
/* Timeouts + client-disconnect aborts                                        */
/* -------------------------------------------------------------------------- */

function createAbortContext(res, timeoutMs) {
  const controller = new AbortController();
  const state = { timedOut: false, clientGone: false };
  const timer = setTimeout(() => {
    state.timedOut = true;
    controller.abort(new Error('timeout'));
  }, timeoutMs);
  const onClose = () => {
    if (!res.writableEnded) {
      state.clientGone = true;
      controller.abort(new Error('client disconnected'));
    }
  };
  res.on('close', onClose);
  return {
    controller,
    state,
    cleanup() {
      clearTimeout(timer);
      res.off('close', onClose);
    },
  };
}

async function readUpstreamError(upstream, secrets) {
  let raw = '';
  try {
    raw = await upstream.text();
  } catch {
    /* ignore body read errors; status is still useful */
  }
  let payload = raw;
  try {
    payload = JSON.parse(raw);
  } catch {
    /* plain-text upstream error */
  }
  let message = extractUpstreamErrorMessage(payload);
  if (!message) message = raw || upstream.statusText || `upstream returned HTTP ${upstream.status}`;
  return { status: upstream.status, message: sanitizeUpstreamMessage(message, secrets) };
}

/* -------------------------------------------------------------------------- */
/* SSE relay                                                                  */
/* -------------------------------------------------------------------------- */

function sseWrite(res, payload) {
  if (res.writableEnded || res.destroyed) return false;
  const data = typeof payload === 'string' ? payload : JSON.stringify(payload);
  try {
    res.write(`data: ${data}\n\n`);
    return true;
  } catch {
    return false;
  }
}

/**
 * Relay an upstream streaming response as normalized SSE.
 * Always terminates with `data: [DONE]`; mid-stream failures emit
 * `data: {"error":"..."}` first.
 */
async function relayStream(upstream, res, kind, { apiKey, abort }) {
  if (res.destroyed || res.writableEnded) return;

  res.status(200);
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let errorSent = false;
  const emitError = (message) => {
    if (errorSent) return;
    errorSent = true;
    sseWrite(res, { error: sanitizeUpstreamMessage(message, [apiKey]) });
  };
  const finish = () => {
    if (res.writableEnded || res.destroyed) return;
    sseWrite(res, '[DONE]');
    try {
      res.end();
    } catch {
      /* client vanished */
    }
  };
  const timeoutMessage = () => `Provider stream timed out after ${AI_TIMEOUT_MS / 1000}s.`;

  const contentType = String(upstream.headers.get('content-type') || '').toLowerCase();

  // Some gateways ignore `stream: true` and answer with a plain JSON body.
  if (contentType.includes('application/json') || contentType.includes('text/json')) {
    try {
      const raw = await upstream.text();
      let payload;
      try {
        payload = JSON.parse(raw);
      } catch {
        emitError('Provider returned an invalid JSON response.');
        return;
      }
      const providerError = extractUpstreamErrorMessage(payload);
      if (isPlainObject(payload) && payload.error) {
        emitError(providerError || 'Provider returned an error.');
        return;
      }
      const text = extractFullText(payload, kind);
      if (text === null) {
        emitError('Provider returned an unexpected response (no text content).');
        return;
      }
      if (text) sseWrite(res, { delta: text });
    } catch (err) {
      if (res.destroyed || res.writableEnded) return;
      emitError(abort && abort.state.timedOut ? timeoutMessage() : `Upstream response error: ${describeFetchError(err)}`);
    } finally {
      finish();
    }
    return;
  }

  if (!upstream.body) {
    emitError('Provider returned an empty stream.');
    finish();
    return;
  }

  const reader = upstream.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const handleBlock = (block) => {
    const dataLines = [];
    for (const line of block.split(/\r?\n/)) {
      if (line.startsWith('data:')) dataLines.push(line.slice(5).replace(/^ /, ''));
    }
    if (dataLines.length === 0) return 'continue'; // comment / event-only block
    const data = dataLines.join('\n').trim();
    if (!data) return 'continue';
    if (data === '[DONE]') return 'done';

    let payload;
    try {
      payload = JSON.parse(data);
    } catch {
      return 'continue'; // tolerate malformed keep-alive-ish events
    }
    if (!isPlainObject(payload)) return 'continue';

    if (payload.error) {
      emitError(extractUpstreamErrorMessage(payload) || 'Provider stream error.');
      return 'error';
    }
    if (payload.type === 'error') {
      emitError(extractUpstreamErrorMessage(payload) || 'Provider stream error.');
      return 'error';
    }

    const text = kind === 'anthropic' ? extractAnthropicStreamDelta(payload) : extractOpenAiStreamDelta(payload);
    if (text) sseWrite(res, { delta: text });
    return 'continue';
  };

  let stop = false;
  try {
    while (!stop) {
      if (res.destroyed || res.writableEnded) break;
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let boundary;
      while ((boundary = buffer.search(/\r?\n\r?\n/)) !== -1) {
        const separator = buffer.slice(boundary).match(/^\r?\n\r?\n/)[0];
        const block = buffer.slice(0, boundary);
        buffer = buffer.slice(boundary + separator.length);
        const result = handleBlock(block);
        if (result === 'done' || result === 'error') {
          stop = true;
          break;
        }
      }
    }
    if (!stop) {
      buffer += decoder.decode();
      if (buffer.trim()) handleBlock(buffer);
    }
  } catch (err) {
    if (!res.destroyed && !res.writableEnded) {
      const message =
        abort && abort.state.timedOut
          ? timeoutMessage()
          : `Upstream stream error: ${describeFetchError(err)}`;
      emitError(message);
    }
  } finally {
    try {
      reader.cancel().catch(() => {});
    } catch {
      /* ignore */
    }
    finish();
  }
}

/* -------------------------------------------------------------------------- */
/* AI route                                                                   */
/* -------------------------------------------------------------------------- */

async function handleAiChat(req, res, config) {
  let plan;
  try {
    plan = planAiRequest(req.body, config);
  } catch {
    return apiError(res, 400, 'Invalid request body.');
  }
  if (plan.error) return apiError(res, 400, plan.error);

  const abort = createAbortContext(res, AI_TIMEOUT_MS);
  let upstream;
  try {
    upstream = await fetch(plan.url, {
      method: 'POST',
      headers: plan.headers,
      body: JSON.stringify(plan.body),
      signal: abort.controller.signal,
      redirect: 'follow',
    });
  } catch (err) {
    abort.cleanup();
    if (res.destroyed || res.writableEnded) return;
    if (abort.state.timedOut) {
      return apiError(res, 504, `Provider request timed out after ${AI_TIMEOUT_MS / 1000}s.`);
    }
    return apiError(res, 502, `Provider request failed: ${sanitizeUpstreamMessage(describeFetchError(err), [plan.apiKey])}`);
  }

  try {
    if (!upstream.ok) {
      const info = await readUpstreamError(upstream, [plan.apiKey]).catch(() => ({
        status: upstream.status,
        message: `upstream returned HTTP ${upstream.status}`,
      }));
      abort.cleanup();
      if (res.destroyed || res.writableEnded) return;
      return apiError(res, 502, `Provider error: ${info.message || `upstream returned HTTP ${info.status}`}`, {
        status: info.status,
      });
    }

    if (plan.stream) {
      await relayStream(upstream, res, plan.kind, { apiKey: plan.apiKey, abort });
      return;
    }

    let raw;
    try {
      raw = await upstream.text();
    } catch (err) {
      abort.cleanup();
      if (res.destroyed || res.writableEnded) return;
      if (abort.state.timedOut) {
        return apiError(res, 504, `Provider request timed out after ${AI_TIMEOUT_MS / 1000}s.`);
      }
      return apiError(res, 502, `Provider response failed: ${sanitizeUpstreamMessage(describeFetchError(err), [plan.apiKey])}`);
    }

    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      abort.cleanup();
      if (res.destroyed || res.writableEnded) return;
      return apiError(res, 502, 'Provider returned a non-JSON response.');
    }

    if (isPlainObject(payload) && payload.error) {
      const message = extractUpstreamErrorMessage(payload) || 'Provider returned an error.';
      abort.cleanup();
      if (res.destroyed || res.writableEnded) return;
      return apiError(res, 502, `Provider error: ${sanitizeUpstreamMessage(message, [plan.apiKey])}`, {
        status: upstream.status,
      });
    }

    const text = extractFullText(payload, plan.kind);
    if (text === null) {
      abort.cleanup();
      if (res.destroyed || res.writableEnded) return;
      return apiError(res, 502, 'Provider returned an unexpected response (no text content).');
    }

    const result = {
      text,
      model: isPlainObject(payload) && typeof payload.model === 'string' && payload.model ? payload.model : plan.model,
    };
    if (isPlainObject(payload) && isPlainObject(payload.usage)) result.usage = payload.usage;

    abort.cleanup();
    if (res.destroyed || res.writableEnded) return;
    res.setHeader('Cache-Control', 'no-store');
    return res.json(result);
  } catch (err) {
    abort.cleanup();
    if (res.destroyed || res.writableEnded) return;
    if (res.headersSent) {
      // The SSE relay had already started; never attempt a JSON error now.
      try {
        sseWrite(res, { error: sanitizeUpstreamMessage(describeFetchError(err), [plan.apiKey]) });
        sseWrite(res, '[DONE]');
        res.end();
      } catch {
        /* connection is gone */
      }
      return;
    }
    if (abort.state.timedOut) {
      return apiError(res, 504, `Provider request timed out after ${AI_TIMEOUT_MS / 1000}s.`);
    }
    return apiError(res, 502, `Provider response error: ${sanitizeUpstreamMessage(describeFetchError(err), [plan.apiKey])}`);
  } finally {
    // Also covers the streaming path: clears the 120 s timer and removes the
    // client-disconnect listener once the relay has finished.
    abort.cleanup();
  }
}

/* -------------------------------------------------------------------------- */
/* TTS                                                                        */
/* -------------------------------------------------------------------------- */

const pythonProbeCache = new Map();

function probePython(candidate) {
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(candidate, ['--version'], { stdio: 'ignore', windowsHide: true });
    } catch {
      resolve(false);
      return;
    }
    let settled = false;
    let timer;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(ok);
    };
    timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      finish(false);
    }, 5000);
    child.once('error', () => finish(false));
    child.once('close', (code) => finish(code === 0));
  });
}

function probePythonCached(candidate) {
  if (!pythonProbeCache.has(candidate)) pythonProbeCache.set(candidate, probePython(candidate));
  return pythonProbeCache.get(candidate);
}

async function choosePython(config) {
  for (const candidate of config.pythonCandidates) {
    // eslint-disable-next-line no-await-in-loop
    if (await probePythonCached(candidate)) return candidate;
  }
  return null;
}

function summarizeWorkerError(raw) {
  const lines = String(raw || '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length === 0) return '';
  let line = lines[lines.length - 1];
  // Prefer a structured {"error": "..."} line if the worker emitted one.
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    if (lines[i].startsWith('{')) {
      try {
        const parsed = JSON.parse(lines[i]);
        if (parsed && typeof parsed.error === 'string' && parsed.error) {
          line = parsed.error;
          break;
        }
      } catch {
        /* not JSON; keep the last line */
      }
    }
  }
  line = line.replace(/\s+/g, ' ').trim();
  return line.length > 500 ? `${line.slice(0, 500)}…` : line;
}

/**
 * Run server/tts_worker.py for one request. Returns
 * `{ ok: true, buffer }` or `{ ok: false, status, message }`.
 */
async function runTtsWorker(config, provider, payload, extension) {
  const python = await choosePython(config);
  if (!python) {
    return {
      ok: false,
      status: 503,
      message:
        'TTS worker unavailable: no Python interpreter found (tried ' +
        `${config.pythonCandidates.join(', ')}). Install Python with edge-tts / gTTS, or set PYTHON_BIN.`,
    };
  }

  let tmpDir;
  try {
    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'lingoloom-tts-'));
  } catch {
    return { ok: false, status: 500, message: 'TTS worker could not create a temporary directory.' };
  }
  const outFile = path.join(tmpDir, `speech.${extension}`);

  try {
    const result = await new Promise((resolve) => {
      let child;
      try {
        const childEnv = { ...process.env, PYTHONUTF8: '1', PYTHONIOENCODING: 'utf-8' };
        // The worker never needs the gateway secret; keep it out of its env.
        delete childEnv.GATEWAY_TOKEN;
        child = spawn(python, [config.workerPath, provider, outFile], {
          stdio: ['pipe', 'pipe', 'pipe'],
          env: childEnv,
          windowsHide: true,
        });
      } catch (err) {
        resolve({ ok: false, status: 503, message: `TTS worker failed to start: ${err.message}` });
        return;
      }

      let stderr = '';
      let stdout = '';
      let settled = false;
      let timer;
      const finish = (r) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(r);
      };

      timer = setTimeout(() => {
        try {
          child.kill('SIGKILL');
        } catch {
          /* ignore */
        }
        finish({ ok: false, status: 504, message: `TTS generation timed out after ${TTS_TIMEOUT_MS / 1000}s.` });
      }, TTS_TIMEOUT_MS);

      child.stdout.setEncoding('utf8');
      child.stderr.setEncoding('utf8');
      child.stdout.on('data', (chunk) => {
        if (stdout.length < 16_384) stdout += chunk;
      });
      child.stderr.on('data', (chunk) => {
        if (stderr.length < 16_384) stderr += chunk;
      });
      child.once('error', (err) => {
        finish({ ok: false, status: 503, message: `TTS worker failed to start: ${err.message}` });
      });
      child.once('close', (code, signal) => {
        if (code === 0) {
          finish({ ok: true });
          return;
        }
        const detail = summarizeWorkerError(stderr || stdout);
        const suffix = detail ? `: ${detail}` : '';
        const how = code === null ? `signal ${signal || 'unknown'}` : `exit code ${code}`;
        finish({ ok: false, status: 503, message: `TTS worker failed (${how})${suffix}` });
      });
      // The worker may exit before reading stdin (e.g. missing module); avoid
      // an unhandled EPIPE. Its exit code carries the real error.
      child.stdin.on('error', () => {});
      try {
        child.stdin.end(JSON.stringify(payload));
      } catch {
        /* reported via 'close' */
      }
    });

    if (!result.ok) return result;

    let stat;
    try {
      stat = await fsp.stat(outFile);
    } catch {
      return { ok: false, status: 503, message: 'TTS worker finished without producing an audio file.' };
    }
    if (!stat.isFile() || stat.size === 0) {
      return { ok: false, status: 503, message: 'TTS worker produced no audio.' };
    }
    if (stat.size > 30 * 1024 * 1024) {
      return { ok: false, status: 502, message: 'TTS audio exceeded the maximum allowed size.' };
    }
    const buffer = await fsp.readFile(outFile);
    return { ok: true, buffer };
  } catch (err) {
    return { ok: false, status: 503, message: `TTS worker error: ${err.message}` };
  } finally {
    // On Windows a killed worker may hold the output file for a few
    // milliseconds after a timeout; retry briefly so temp audio is not left
    // behind.
    for (let attempt = 0; attempt < 10; attempt += 1) {
      try {
        // eslint-disable-next-line no-await-in-loop
        await fsp.rm(tmpDir, { recursive: true, force: true });
        break;
      } catch {
        // eslint-disable-next-line no-await-in-loop
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
  }
}

async function handleTts(req, res, config) {
  const body = req.body;
  if (!isPlainObject(body)) return apiError(res, 400, 'Request body must be a JSON object.');

  const provider = typeof body.provider === 'string' ? body.provider.trim().toLowerCase() : '';
  if (!TTS_PROVIDERS.includes(provider)) {
    return apiError(res, 400, `Invalid TTS provider. Use one of: ${TTS_PROVIDERS.join(', ')}.`);
  }

  if (typeof body.text !== 'string') return apiError(res, 400, 'text must be a string.');
  const text = body.text;
  if (text.trim().length === 0) return apiError(res, 400, 'text must not be empty.');
  if (text.length > TTS_TEXT_MAX) return apiError(res, 400, `text must be at most ${TTS_TEXT_MAX} characters.`);
  if (text.includes('\u0000')) return apiError(res, 400, 'text contains invalid characters.');

  let voice = '';
  if (body.voice !== undefined && body.voice !== null) {
    if (typeof body.voice !== 'string') return apiError(res, 400, 'voice must be a string.');
    voice = body.voice.trim().slice(0, 120);
  }
  let lang = 'en';
  if (body.lang !== undefined && body.lang !== null) {
    if (typeof body.lang !== 'string') return apiError(res, 400, 'lang must be a string.');
    const trimmed = body.lang.trim().toLowerCase();
    if (trimmed) lang = trimmed.slice(0, 16);
  }
  let rate = 1.0;
  if (body.rate !== undefined && body.rate !== null) {
    const numeric = typeof body.rate === 'number' ? body.rate : Number(body.rate);
    if (Number.isFinite(numeric)) rate = Math.min(2.5, Math.max(0.25, numeric));
  }
  const slow = body.slow === true;

  const extension = provider === 'espeak' ? 'wav' : 'mp3';
  const result = await runTtsWorker(
    config,
    provider,
    { text, voice: voice || (provider === 'edge' ? DEFAULT_EDGE_VOICE : ''), lang, rate, slow },
    extension,
  );

  if (!result.ok) return apiError(res, result.status || 503, result.message);
  if (res.destroyed || res.writableEnded) return undefined;

  res.status(200);
  res.setHeader('Content-Type', provider === 'espeak' ? 'audio/wav' : 'audio/mpeg');
  res.setHeader('Content-Length', String(result.buffer.length));
  res.setHeader('Cache-Control', 'public, max-age=86400');
  res.setHeader('Content-Disposition', `inline; filename="lingoloom-${provider}.${extension}"`);
  return res.end(result.buffer);
}

/* -------------------------------------------------------------------------- */
/* Dictionary                                                                 */
/* -------------------------------------------------------------------------- */

const NAMED_ENTITIES = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '–',
  mdash: '—',
  hellip: '…',
  lsquo: '‘',
  rsquo: '’',
  ldquo: '“',
  rdquo: '”',
  middot: '·',
  copy: '©',
  reg: '®',
  deg: '°',
  times: '×',
  divide: '÷',
};

export function decodeHtmlEntities(input) {
  return String(input).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]+);/g, (match, entity) => {
    if (entity[0] === '#') {
      const code = entity[1] === 'x' || entity[1] === 'X' ? Number.parseInt(entity.slice(2), 16) : Number.parseInt(entity.slice(1), 10);
      if (Number.isFinite(code) && code > 0 && code <= 0x10ffff) {
        try {
          return String.fromCodePoint(code);
        } catch {
          return match;
        }
      }
      return match;
    }
    const key = entity.toLowerCase();
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, key) ? NAMED_ENTITIES[key] : match;
  });
}

/** Strip HTML tags / entities from Wiktionary definition and example strings. */
export function stripHtml(input) {
  if (typeof input !== 'string') return '';
  let text = input;
  text = text.replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, ' ');
  text = text.replace(/<br\s*\/?>/gi, ' ');
  text = text.replace(/<\/(p|div|li|dd|dt|tr|h[1-6])>/gi, ' ');
  text = text.replace(/<[^>]*>/g, '');
  text = decodeHtmlEntities(text);
  return text.replace(/\s+/g, ' ').trim();
}

/** Normalize a dictionaryapi.dev `/api/v2/entries/<lang>/<word>` payload. */
export function normalizeDictionaryApi(payload, requestedWord) {
  if (!Array.isArray(payload)) return null;
  let word = '';
  let phonetic = '';
  const byPartOfSpeech = new Map();

  for (const entry of payload) {
    if (!isPlainObject(entry)) continue;
    if (!word && typeof entry.word === 'string' && entry.word.trim()) word = entry.word.trim();
    if (!phonetic && typeof entry.phonetic === 'string' && entry.phonetic.trim()) phonetic = entry.phonetic.trim();
    if (!phonetic && Array.isArray(entry.phonetics)) {
      const found = entry.phonetics.find((item) => isPlainObject(item) && typeof item.text === 'string' && item.text.trim());
      if (found) phonetic = found.text.trim();
    }
    if (!Array.isArray(entry.meanings)) continue;
    for (const meaning of entry.meanings) {
      if (!isPlainObject(meaning)) continue;
      const partOfSpeech =
        typeof meaning.partOfSpeech === 'string' && meaning.partOfSpeech.trim() ? meaning.partOfSpeech.trim() : 'unknown';
      const definitions = [];
      for (const definition of Array.isArray(meaning.definitions) ? meaning.definitions : []) {
        if (!isPlainObject(definition) || typeof definition.definition !== 'string' || !definition.definition.trim()) continue;
        const item = { definition: definition.definition.trim() };
        if (typeof definition.example === 'string' && definition.example.trim()) item.example = definition.example.trim();
        definitions.push(item);
      }
      if (definitions.length === 0) continue;
      if (!byPartOfSpeech.has(partOfSpeech)) byPartOfSpeech.set(partOfSpeech, []);
      byPartOfSpeech.get(partOfSpeech).push(...definitions);
    }
  }

  const entries = [...byPartOfSpeech.entries()].map(([partOfSpeech, definitions]) => ({ partOfSpeech, definitions }));
  if (entries.length === 0) return null;
  return { source: 'dictionaryapi', word: word || requestedWord, phonetic, entries };
}

/**
 * Normalize a Wiktionary REST `page/definition` payload. Top-level keys are
 * language codes; prefer the requested language, then `en`, then the first.
 */
export function normalizeWiktionary(payload, requestedWord, lang) {
  if (!isPlainObject(payload)) return null;
  const keys = Object.keys(payload).filter((key) => Array.isArray(payload[key]) && payload[key].length > 0);
  if (keys.length === 0) return null;

  const wanted = String(lang || 'en').toLowerCase();
  let languageKey;
  if (keys.includes(wanted)) languageKey = wanted;
  else if (keys.includes('en')) languageKey = 'en';
  else languageKey = keys[0];

  const entries = [];
  for (const item of payload[languageKey]) {
    if (!isPlainObject(item)) continue;
    const partOfSpeech = typeof item.partOfSpeech === 'string' && item.partOfSpeech.trim() ? item.partOfSpeech.trim() : 'unknown';
    const definitions = [];
    for (const definition of Array.isArray(item.definitions) ? item.definitions : []) {
      if (!isPlainObject(definition) || typeof definition.definition !== 'string') continue;
      const text = stripHtml(definition.definition);
      if (!text) continue;
      const normalized = { definition: text };
      let example = '';
      if (Array.isArray(definition.parsedExamples)) {
        for (const parsed of definition.parsedExamples) {
          if (isPlainObject(parsed) && typeof parsed.example === 'string') {
            example = stripHtml(parsed.example);
            if (example) break;
          }
        }
      }
      if (!example && Array.isArray(definition.examples)) {
        for (const rawExample of definition.examples) {
          if (typeof rawExample === 'string') {
            example = stripHtml(rawExample);
            if (example) break;
          }
        }
      }
      if (example) normalized.example = example;
      definitions.push(normalized);
    }
    if (definitions.length > 0) entries.push({ partOfSpeech, definitions });
  }
  if (entries.length === 0) return null;
  return { source: 'wiktionary', word: requestedWord, phonetic: '', entries };
}

function parseDictionaryQuery(query) {
  const raw = isPlainObject(query) ? query : {};
  let source = 'dictionaryapi';
  if (raw.source !== undefined && raw.source !== null) {
    if (typeof raw.source !== 'string') return { error: 'source must be a single string value.' };
    if (raw.source.trim()) source = raw.source.trim().toLowerCase();
  }
  if (!DICTIONARY_SOURCES.includes(source)) {
    return { error: `Invalid source. Use one of: ${DICTIONARY_SOURCES.join(', ')}.` };
  }
  if (typeof raw.word !== 'string') return { error: 'Query parameter "word" is required.' };
  const word = raw.word.trim();
  if (!word) return { error: 'Query parameter "word" is required.' };
  if (word.length > DICT_WORD_MAX) return { error: `word must be at most ${DICT_WORD_MAX} characters.` };
  if (/[\u0000-\u001f\u007f]/.test(word)) return { error: 'word contains invalid characters.' };
  let lang = 'en';
  if (raw.lang !== undefined && raw.lang !== null) {
    if (typeof raw.lang !== 'string') return { error: 'lang must be a single string value.' };
    if (raw.lang.trim()) lang = raw.lang.trim().toLowerCase();
  }
  if (!DICT_LANG_RE.test(lang)) return { error: 'Invalid lang. Use a language code such as "en" or "es".' };
  return { source, word, lang };
}

async function handleDictionary(req, res, config) {
  const query = parseDictionaryQuery(req.query);
  if (query.error) return apiError(res, 400, query.error);
  const { source, word, lang } = query;
  const abort = createAbortContext(res, DICTIONARY_TIMEOUT_MS);

  try {
    let upstream;
    let result;

    if (source === 'dictionaryapi') {
      const url = `${config.dictionaryApiBase}/api/v2/entries/${encodeURIComponent(lang)}/${encodeURIComponent(word)}`;
      upstream = await fetch(url, {
        headers: { accept: 'application/json', 'user-agent': DICTIONARY_USER_AGENT },
        signal: abort.controller.signal,
        redirect: 'follow',
      });
      if (upstream.status === 404) {
        return apiError(res, 404, `No dictionary entry found for "${word}".`);
      }
      if (!upstream.ok) {
        const info = await readUpstreamError(upstream, []);
        return apiError(res, 502, `Dictionary lookup failed: ${info.message || `upstream returned HTTP ${upstream.status}`}`);
      }
      let payload;
      try {
        payload = await upstream.json();
      } catch {
        return apiError(res, 502, 'Dictionary lookup failed: upstream returned invalid JSON.');
      }
      result = normalizeDictionaryApi(payload, word);
    } else {
      const url = `${config.wiktionaryBase}/api/rest_v1/page/definition/${encodeURIComponent(word)}`;
      upstream = await fetch(url, {
        headers: {
          accept: 'application/json',
          'user-agent': DICTIONARY_USER_AGENT,
          'accept-language': 'en',
        },
        signal: abort.controller.signal,
        redirect: 'follow',
      });
      if (upstream.status === 404) {
        return apiError(res, 404, `No Wiktionary entry found for "${word}".`);
      }
      if (!upstream.ok) {
        const info = await readUpstreamError(upstream, []);
        return apiError(res, 502, `Dictionary lookup failed: ${info.message || `upstream returned HTTP ${upstream.status}`}`);
      }
      let payload;
      try {
        payload = await upstream.json();
      } catch {
        return apiError(res, 502, 'Dictionary lookup failed: upstream returned invalid JSON.');
      }
      result = normalizeWiktionary(payload, word, lang);
    }

    if (!result) return apiError(res, 404, `No definitions found for "${word}".`);
    if (res.destroyed || res.writableEnded) return undefined;
    return res.json(result);
  } catch (err) {
    if (res.destroyed || res.writableEnded) return undefined;
    if (abort.state.timedOut) {
      return apiError(res, 502, `Dictionary lookup timed out after ${DICTIONARY_TIMEOUT_MS / 1000}s.`);
    }
    return apiError(res, 502, `Dictionary lookup failed: ${sanitizeUpstreamMessage(describeFetchError(err), [])}`);
  } finally {
    abort.cleanup();
  }
}

/* -------------------------------------------------------------------------- */
/* Auth + CORS middleware                                                     */
/* -------------------------------------------------------------------------- */

function safeTokenEqual(a, b) {
  const digestA = createHash('sha256').update(String(a)).digest();
  const digestB = createHash('sha256').update(String(b)).digest();
  return timingSafeEqual(digestA, digestB);
}

function requireGatewayToken(config) {
  return (req, res, next) => {
    if (!config.gatewayToken) return next();
    const provided = req.get('x-gateway-token') || '';
    if (provided && safeTokenEqual(provided, config.gatewayToken)) return next();
    return apiError(res, 401, 'Unauthorized: missing or invalid gateway token.');
  };
}

function apiCors(req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Gateway-Token, X-Requested-With');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') return res.status(204).end();
  return next();
}

/* -------------------------------------------------------------------------- */
/* App                                                                        */
/* -------------------------------------------------------------------------- */

export function createApp(config = readConfig()) {
  const app = express();
  app.disable('x-powered-by');

  // CORS first so even body-parser / auth errors carry the CORS headers.
  app.use('/api', apiCors);

  // Token auth for the protected routes runs before body parsing so an
  // unauthenticated caller cannot make the gateway parse a large payload.
  const tokenGuard = requireGatewayToken(config);
  app.use('/api/ai', tokenGuard);
  app.use('/api/tts', tokenGuard);

  app.use(express.json({ limit: '2mb' }));

  // Public routes.
  app.get('/api/health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({
      ok: true,
      service: SERVICE,
      version: VERSION,
      features: {
        ai: true,
        tts: [...TTS_PROVIDERS],
        dictionary: [...DICTIONARY_SOURCES],
      },
    });
  });

  app.get('/api', (req, res) => {
    res.json({
      service: SERVICE,
      version: VERSION,
      endpoints: [
        'GET /api/health',
        'POST /api/ai/chat',
        'POST /api/tts',
        'GET /api/dictionary?source=dictionaryapi|wiktionary&word=...&lang=en',
      ],
    });
  });

  app.post('/api/ai/chat', (req, res) => handleAiChat(req, res, config));
  app.post('/api/tts', (req, res) => handleTts(req, res, config));
  app.get('/api/dictionary', (req, res) => handleDictionary(req, res, config));

  // Unknown /api routes never fall through to the SPA.
  app.use('/api', (req, res) => apiError(res, 404, 'API endpoint not found.'));

  // Static frontend + SPA fallback. Missing `dist/` is fine: health and all
  // API routes work without it, non-API requests get a helpful 404.
  const indexFile = path.join(config.distDir, 'index.html');
  const hasDist = () => {
    try {
      return fs.statSync(indexFile).isFile();
    } catch {
      return false;
    }
  };

  app.use(
    express.static(config.distDir, {
      index: false,
      redirect: false,
      fallthrough: true,
      etag: true,
      maxAge: 0,
    }),
  );

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const extension = path.extname(req.path).toLowerCase();
    // Missing assets (e.g. /assets/foo.js) should 404 instead of returning HTML.
    if (extension && extension !== '.html') return next();
    if (!hasDist()) {
      return res.status(404).json({
        error: {
          message:
            'LingoLoom frontend is not built. Run "pnpm build" in the project root (or set DIST_DIR) and restart the gateway. ' +
            'The API is available under /api.',
        },
        service: SERVICE,
      });
    }
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(indexFile, (err) => {
      if (err && !res.headersSent) next(err);
    });
  });

  // JSON 404 for everything else (unknown non-GET routes, missing assets).
  app.use((req, res) => {
    if (req.path.startsWith('/api')) return apiError(res, 404, 'API endpoint not found.');
    return apiError(res, 404, 'Not found.');
  });

  // Final JSON error handler: never expose stack traces or request bodies.
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    let status = 500;
    let message = 'Internal gateway error.';
    if (err) {
      if (err.type === 'entity.too.large' || err.status === 413) {
        status = 413;
        message = 'Request body is too large (limit 2 MB).';
      } else if (err.type === 'entity.parse.failed' || (err instanceof SyntaxError && err.status === 400)) {
        status = 400;
        message = 'Invalid JSON request body.';
      } else if (typeof err.status === 'number' && err.status >= 400 && err.status < 500) {
        status = err.status;
        message = err.expose && typeof err.message === 'string' ? err.message : 'Bad request.';
      } else if (typeof err.status === 'number' && err.status >= 500 && err.status < 600) {
        status = err.status;
      }
    }
    if (status >= 500) {
      // Method + path only: never request bodies, headers, query strings or keys.
      console.error(`[${SERVICE}] ${req.method} ${req.path} failed with HTTP ${status}`);
    }
    return res.status(status).json({ error: { message } });
  });

  return app;
}

/* -------------------------------------------------------------------------- */
/* Startup                                                                    */
/* -------------------------------------------------------------------------- */

export function startServer(config = readConfig()) {
  const app = createApp(config);
  const server = app.listen(config.port, config.host, () => {
    const address = server.address();
    const port = address && typeof address === 'object' ? address.port : config.port;
    let distNote;
    try {
      distNote = fs.statSync(path.join(config.distDir, 'index.html')).isFile()
        ? 'ready'
        : 'missing — API-only mode; run "pnpm build" or set DIST_DIR';
    } catch {
      distNote = 'missing — API-only mode; run "pnpm build" or set DIST_DIR';
    }
    console.log(`[${SERVICE}] v${VERSION} listening on http://${config.host}:${port}`);
    console.log(`[${SERVICE}] static dist: ${config.distDir} (${distNote})`);
    console.log(
      `[${SERVICE}] auth: ${config.gatewayToken ? 'GATEWAY_TOKEN required for /api/ai/* and /api/tts' : 'no gateway token'}; ` +
        `custom AI hosts: ${config.allowCustomAiHosts ? 'allowed' : 'restricted to built-in provider hosts'}`,
    );
  });

  server.on('error', (err) => {
    console.error(`[${SERVICE}] failed to listen on ${config.host}:${config.port}: ${err.code || err.message}`);
    process.exit(1);
  });

  let shuttingDown = false;
  const shutdown = (signal) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[${SERVICE}] ${signal} received, shutting down`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5000).unref();
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  return server;
}

function isMainModule() {
  try {
    const entry = process.argv[1] ? fs.realpathSync(process.argv[1]) : '';
    const self = fs.realpathSync(__filename);
    return entry !== '' && entry.toLowerCase() === self.toLowerCase();
  } catch {
    return false;
  }
}

if (isMainModule()) {
  startServer();
}

export { PROVIDER_MAP, PROVIDERS, DEFAULT_PROVIDER_ID, getProvider };
