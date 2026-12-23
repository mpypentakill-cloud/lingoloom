#!/usr/bin/env node
/**
 * LingoLoom gateway smoke test — dependency-free (Node >= 20).
 *
 *   node server/smoke-test.mjs
 *
 * Spawns a mock AI / Wiktionary upstream and several gateway instances on
 * ephemeral ports (never 8787/8788), then exercises the public contract:
 * health, CORS, static serving, token auth, allowlist/SSRF guard, OpenAI +
 * Anthropic streaming / non-streaming, error paths, TTS and dictionary.
 *
 * Live-network checks (dictionaryapi.dev, Edge TTS) are reported as SKIP when
 * the upstream is unreachable, so the suite still works offline. All other
 * checks are deterministic.
 */
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  buildAnthropicMessagesUrl,
  buildOpenAiChatUrl,
  decodeHtmlEntities,
  normalizeDictionaryApi,
  normalizeWiktionary,
  parseExtraHosts,
  readConfig,
  resolveAiBaseUrl,
  stripHtml,
} from './index.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVER_ENTRY = path.join(ROOT, 'server', 'index.mjs');
const PYTHON_BIN = process.env.PYTHON_BIN || '';
const TOKEN = 'smoke-token-abc123';
const SECRET_KEY = 'sk-test-secret-123456';

const results = [];
let passed = 0;
let failed = 0;
let skipped = 0;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function expect(condition, message) {
  if (!condition) throw new Error(message || 'expectation failed');
}

function skip(reason) {
  return { skip: reason };
}

async function test(name, fn) {
  const started = Date.now();
  try {
    const outcome = await fn();
    if (outcome && outcome.skip) {
      skipped += 1;
      results.push({ name, status: 'SKIP', note: outcome.skip, ms: Date.now() - started });
      console.log(`  ~ SKIP  ${name} — ${outcome.skip}`);
    } else {
      passed += 1;
      results.push({ name, status: 'PASS', ms: Date.now() - started });
      console.log(`  ✓ PASS  ${name} (${Date.now() - started}ms)`);
    }
  } catch (err) {
    failed += 1;
    results.push({ name, status: 'FAIL', error: err.message, ms: Date.now() - started });
    console.log(`  ✗ FAIL  ${name} — ${err.message}`);
  }
}

/* -------------------------------------------------------------------------- */
/* HTTP helpers                                                               */
/* -------------------------------------------------------------------------- */

async function request(url, { method = 'GET', headers = {}, body, raw = false } = {}) {
  const init = { method, headers: { ...headers } };
  if (body !== undefined) {
    init.body = typeof body === 'string' ? body : JSON.stringify(body);
    if (!init.headers['content-type']) init.headers['content-type'] = 'application/json';
  }
  const res = await fetch(url, init);
  const buffer = Buffer.from(await res.arrayBuffer());
  let json;
  try {
    json = JSON.parse(buffer.toString('utf8'));
  } catch {
    json = undefined;
  }
  return { status: res.status, headers: res.headers, buffer, text: buffer.toString('utf8'), json };
}

function postJson(url, body, headers = {}) {
  return request(url, { method: 'POST', body, headers });
}

function parseSse(text) {
  const events = [];
  for (const block of text.split(/\r?\n\r?\n/)) {
    const dataLines = block
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).replace(/^ /, ''));
    if (dataLines.length === 0) continue;
    const data = dataLines.join('\n');
    if (data === '[DONE]') {
      events.push({ done: true });
      continue;
    }
    events.push({ data: JSON.parse(data) });
  }
  return events;
}

/* -------------------------------------------------------------------------- */
/* Mock upstream                                                              */
/* -------------------------------------------------------------------------- */

function createMockUpstream() {
  const state = { requests: [], slowStreamClosed: false };

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    let body = null;
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch {
        body = raw;
      }
    }
    const url = new URL(req.url, 'http://127.0.0.1');
    state.requests.push({ method: req.method, path: url.pathname, headers: req.headers, body });

    const sendJson = (status, obj) => {
      const text = JSON.stringify(obj);
      res.writeHead(status, { 'content-type': 'application/json', 'content-length': Buffer.byteLength(text) });
      res.end(text);
    };
    const sseHeaders = () => {
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache',
        connection: 'keep-alive',
      });
    };
    const sendChunked = async (text, chunkSize = 23) => {
      const buffer = Buffer.from(text, 'utf8');
      for (let offset = 0; offset < buffer.length; offset += chunkSize) {
        if (res.destroyed) return;
        res.write(buffer.subarray(offset, offset + chunkSize));
        // eslint-disable-next-line no-await-in-loop
        await sleep(2);
      }
      res.end();
    };

    /* ---------------------------- OpenAI-compatible ---------------------------- */
    if (req.method === 'POST' && url.pathname === '/openai/v1/chat/completions') {
      const model = body && body.model;
      if (model === 'error-model') {
        sendJson(401, {
          error: {
            message: `Incorrect API key provided: ${SECRET_KEY}. Check your key.`,
            type: 'invalid_request_error',
          },
        });
        return;
      }
      if (body && body.stream) {
        if (model === 'json-fallback') {
          sendJson(200, {
            id: 'mock-json',
            model: 'mock-model',
            choices: [{ message: { role: 'assistant', content: 'Fallback JSON text' }, finish_reason: 'stop' }],
          });
          return;
        }
        if (model === 'midstream-error') {
          sseHeaders();
          res.write('data: {"choices":[{"delta":{"content":"Partial"}}]}\n\n');
          await sleep(10);
          res.write('data: {"error":{"message":"overloaded upstream"}}\n\n');
          res.end();
          return;
        }
        if (model === 'socket-drop') {
          sseHeaders();
          res.write('data: {"choices":[{"delta":{"content":"Before drop"}}]}\n\n');
          await sleep(20);
          res.destroy();
          return;
        }
        if (model === 'slow-stream') {
          sseHeaders();
          res.write('data: {"choices":[{"delta":{"content":"first"}}]}\n\n');
          const interval = setInterval(() => {
            if (res.destroyed || res.writableEnded) return;
            res.write('data: {"choices":[{"delta":{"content":"tick"}}]}\n\n');
          }, 100);
          res.on('close', () => {
            clearInterval(interval);
            if (!res.writableEnded) state.slowStreamClosed = true;
          });
          return;
        }
        const sse = [
          'data: {"id":"mock","choices":[{"delta":{"role":"assistant"}}]}\n\n',
          'data: {"choices":[{"delta":{"reasoning_content":"hidden reasoning"}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
          'data: {"choices":[{"delta":{"content":", 世界!"}}]}\n\n',
          'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
          'data: [DONE]\n\n',
        ].join('');
        sseHeaders();
        await sendChunked(sse, 23); // splits UTF-8 characters and [DONE] across chunks
        return;
      }
      sendJson(200, {
        id: 'mock',
        object: 'chat.completion',
        model: 'mock-model',
        choices: [{ index: 0, message: { role: 'assistant', content: 'Hello from mock' }, finish_reason: 'stop' }],
        usage: { prompt_tokens: 9, completion_tokens: 3, total_tokens: 12 },
      });
      return;
    }

    /* -------------------------------- Anthropic ------------------------------- */
    if (req.method === 'POST' && url.pathname === '/anthropic/v1/messages') {
      if (body && body.stream) {
        const sse = [
          'event: message_start\ndata: {"type":"message_start","message":{"id":"msg_mock","role":"assistant","content":[],"model":"claude-mock","usage":{"input_tokens":10,"output_tokens":1}}}\n\n',
          'event: content_block_start\ndata: {"type":"content_block_start","index":0,"content_block":{"type":"text","text":""}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"thinking_delta","thinking":"secret thoughts"}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Bonjour"}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":" le monde"}}\n\n',
          'event: content_block_stop\ndata: {"type":"content_block_stop","index":0}\n\n',
          'event: message_delta\ndata: {"type":"message_delta","delta":{"stop_reason":"end_turn"},"usage":{"output_tokens":4}}\n\n',
          'event: message_stop\ndata: {"type":"message_stop"}\n\n',
        ].join('');
        sseHeaders();
        await sendChunked(sse, 41);
        return;
      }
      sendJson(200, {
        id: 'msg_mock',
        type: 'message',
        role: 'assistant',
        model: 'claude-mock',
        content: [
          { type: 'text', text: 'Bonjour' },
          { type: 'text', text: ' le monde' },
        ],
        stop_reason: 'end_turn',
        usage: { input_tokens: 12, output_tokens: 4 },
      });
      return;
    }

    /* ------------------------------- Wiktionary ------------------------------- */
    const wikiPrefix = '/wiktionary/api/rest_v1/page/definition/';
    if (req.method === 'GET' && url.pathname.startsWith(wikiPrefix)) {
      const word = decodeURIComponent(url.pathname.slice(wikiPrefix.length));
      if (word === 'missingword') {
        sendJson(404, { title: 'Not found', type: 'https://mediawiki.org/wiki/HyperSwitch/errors/not_found' });
        return;
      }
      if (word === 'hola') {
        sendJson(200, {
          es: [
            {
              partOfSpeech: 'Interjection',
              definitions: [
                {
                  definition: 'A greeting: <a href="/wiki/hola">hello</a>.',
                  parsedExamples: [{ example: '<b>¡Hola!</b> &amp; welcome' }],
                },
              ],
            },
          ],
          en: [{ partOfSpeech: 'Noun', definitions: [{ definition: 'An English entry.' }] }],
        });
        return;
      }
      sendJson(200, {
        en: [
          {
            partOfSpeech: 'Noun',
            language: 'English',
            definitions: [
              {
                definition: 'The occurrence of events by chance in a happy or beneficial way.',
                parsedExamples: [{ example: 'a fortunate stroke of <a href="/wiki/serendipity">serendipity</a> &amp; more' }],
              },
              { definition: 'An unsought, unintended discovery.' },
            ],
          },
        ],
      });
      return;
    }

    sendJson(404, { error: { message: 'mock: unknown route' } });
  });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const port = server.address().port;
      resolve({ server, state, port, base: `http://127.0.0.1:${port}` });
    });
  });
}

/* -------------------------------------------------------------------------- */
/* Gateway process management                                                 */
/* -------------------------------------------------------------------------- */

function buildEnv(overrides) {
  const env = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  for (const [key, value] of Object.entries(overrides)) {
    for (const existing of Object.keys(env)) {
      if (existing !== key && existing.toLowerCase() === key.toLowerCase()) delete env[existing];
    }
    if (value === undefined) delete env[key];
    else env[key] = value;
  }
  return env;
}

function startGateway(envOverrides) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [SERVER_ENTRY], {
      cwd: ROOT,
      env: buildEnv({
        HOST: '127.0.0.1',
        PORT: '0',
        ALLOW_CUSTOM_AI_HOSTS: '',
        EXTRA_AI_HOSTS: '',
        GATEWAY_TOKEN: '',
        DIST_DIR: '',
        PYTHON_BIN,
        ...envOverrides,
      }),
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      try {
        child.kill();
      } catch {
        /* ignore */
      }
      reject(new Error(`gateway start timeout:\n${stdout}\n${stderr}`));
    }, 15_000);
    const onData = (chunk) => {
      stdout += chunk.toString('utf8');
      const match = stdout.match(/listening on http:\/\/[^:]+:(\d+)/);
      if (match && !settled) {
        settled = true;
        clearTimeout(timer);
        const port = Number(match[1]);
        resolve({
          child,
          port,
          base: `http://127.0.0.1:${port}`,
          logs: () => stdout + stderr,
        });
      }
    };
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', onData);
    child.stderr.on('data', (chunk) => {
      stderr += chunk;
    });
    child.once('exit', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(new Error(`gateway exited early (${code}):\n${stdout}\n${stderr}`));
      }
    });
  });
}

async function stopGateway(gateway) {
  if (!gateway || !gateway.child || gateway.child.exitCode !== null) return;
  const exited = new Promise((resolve) => gateway.child.once('exit', resolve));
  try {
    gateway.child.kill();
  } catch {
    /* ignore */
  }
  await Promise.race([exited, sleep(6000)]);
  if (gateway.child.exitCode === null) {
    try {
      gateway.child.kill('SIGKILL');
    } catch {
      /* ignore */
    }
  }
}

/* -------------------------------------------------------------------------- */
/* Main                                                                       */
/* -------------------------------------------------------------------------- */

async function main() {
  console.log('LingoLoom gateway smoke test');
  console.log(`node ${process.version} · root ${ROOT}`);
  if (!PYTHON_BIN) console.log('PYTHON_BIN not set — TTS live checks will use python3/python/py from PATH.');

  const tmpRoot = await fsp.mkdtemp(path.join(os.tmpdir(), 'lingoloom-smoke-'));
  const distDir = path.join(tmpRoot, 'dist');
  await fsp.mkdir(path.join(distDir, 'assets'), { recursive: true });
  await fsp.writeFile(
    path.join(distDir, 'index.html'),
    '<!doctype html><html><head><title>LingoLoom smoke</title></head><body><div id="root">SPA_INDEX_MARKER</div></body></html>',
  );
  await fsp.writeFile(path.join(distDir, 'assets', 'app.js'), 'window.__lingoloomSmoke = true;\n');
  const missingDist = path.join(tmpRoot, 'dist-does-not-exist');

  const mock = await createMockUpstream();
  const gateways = [];

  try {
    const gatewayA = await startGateway({
      ALLOW_CUSTOM_AI_HOSTS: '1',
      DIST_DIR: distDir,
      WIKTIONARY_BASE_URL: `${mock.base}/wiktionary`,
    });
    gateways.push(gatewayA);
    const gatewayB = await startGateway({
      DIST_DIR: missingDist,
      WIKTIONARY_BASE_URL: `${mock.base}/wiktionary`,
    });
    gateways.push(gatewayB);
    const gatewayC = await startGateway({
      ALLOW_CUSTOM_AI_HOSTS: '1',
      GATEWAY_TOKEN: TOKEN,
      DIST_DIR: missingDist,
      WIKTIONARY_BASE_URL: `${mock.base}/wiktionary`,
    });
    gateways.push(gatewayC);
    const gatewayD = await startGateway({
      DIST_DIR: missingDist,
      PATH: '',
      PYTHON_BIN: '',
      EDGE_TTS_PYTHON: '',
    });
    gateways.push(gatewayD);

    console.log('\n[1] Health, CORS, API index, static serving');

    await test('GET /api/health returns contract JSON with CORS headers', async () => {
      const r = await request(`${gatewayA.base}/api/health`);
      expect(r.status === 200, `status ${r.status}`);
      expect(r.json.ok === true && r.json.service === 'lingoloom-gateway' && r.json.version === '0.1.0', 'unexpected health body');
      expect(r.json.features.ai === true, 'features.ai');
      expect(JSON.stringify(r.json.features.tts) === JSON.stringify(['edge', 'gtts', 'espeak']), 'features.tts');
      expect(JSON.stringify(r.json.features.dictionary) === JSON.stringify(['dictionaryapi', 'wiktionary']), 'features.dictionary');
      expect(r.headers.get('access-control-allow-origin') === '*', 'missing ACAO');
      expect((r.headers.get('access-control-allow-methods') || '').toUpperCase().includes('POST'), 'missing ACAM');
      const allowed = (r.headers.get('access-control-allow-headers') || '').toLowerCase();
      for (const header of ['content-type', 'authorization', 'x-gateway-token', 'x-requested-with']) {
        expect(allowed.includes(header), `missing allowed header ${header}`);
      }
      return null;
    });

    await test('OPTIONS /api/ai/chat preflight -> 204 with CORS headers', async () => {
      const r = await request(`${gatewayA.base}/api/ai/chat`, {
        method: 'OPTIONS',
        headers: {
          origin: 'https://static.example.test',
          'access-control-request-method': 'POST',
          'access-control-request-headers': 'content-type,x-gateway-token',
        },
      });
      expect(r.status === 204, `status ${r.status}`);
      expect(r.headers.get('access-control-allow-origin') === '*', 'missing ACAO');
      expect((r.headers.get('access-control-allow-methods') || '').toUpperCase() === 'GET,POST,OPTIONS', 'ACAM');
      return null;
    });

    await test('GET /api lists the service and endpoints', async () => {
      const r = await request(`${gatewayA.base}/api`);
      expect(r.status === 200, `status ${r.status}`);
      expect(r.json.service === 'lingoloom-gateway', 'service');
      expect(Array.isArray(r.json.endpoints) && r.json.endpoints.length >= 4, 'endpoints');
      return null;
    });

    await test('static: GET / serves dist/index.html', async () => {
      const r = await request(`${gatewayA.base}/`);
      expect(r.status === 200, `status ${r.status}`);
      expect((r.headers.get('content-type') || '').includes('text/html'), 'content-type');
      expect(r.text.includes('SPA_INDEX_MARKER'), 'index body');
      return null;
    });

    await test('static: SPA route falls back to index.html', async () => {
      const r = await request(`${gatewayA.base}/practice/roleplay/some-deep-route?x=1`);
      expect(r.status === 200, `status ${r.status}`);
      expect((r.headers.get('content-type') || '').includes('text/html'), 'content-type');
      expect(r.text.includes('SPA_INDEX_MARKER'), 'index body');
      return null;
    });

    await test('static: real asset is served; missing asset 404s (no HTML fallback)', async () => {
      const asset = await request(`${gatewayA.base}/assets/app.js`);
      expect(asset.status === 200, `asset status ${asset.status}`);
      expect(asset.text.includes('__lingoloomSmoke'), 'asset body');
      expect((asset.headers.get('content-type') || '').includes('javascript'), 'asset content-type');
      const missing = await request(`${gatewayA.base}/assets/nope.js`);
      expect(missing.status === 404, `missing asset status ${missing.status}`);
      expect(missing.json && missing.json.error && missing.json.error.message, 'missing asset JSON error');
      return null;
    });

    await test('static: unknown /api route returns JSON 404 (not index.html)', async () => {
      const r = await request(`${gatewayA.base}/api/does-not-exist`);
      expect(r.status === 404, `status ${r.status}`);
      expect(r.json && r.json.error && r.json.error.message, 'JSON error');
      expect(!r.text.includes('SPA_INDEX_MARKER'), 'must not be index.html');
      return null;
    });

    await test('static: missing dist/ is handled gracefully (health OK, / -> helpful 404)', async () => {
      const health = await request(`${gatewayB.base}/api/health`);
      expect(health.status === 200 && health.json.ok === true, 'health should work without dist');
      const root = await request(`${gatewayB.base}/`);
      expect(root.status === 404, `root status ${root.status}`);
      expect(root.json && /not built/i.test(root.json.error.message), 'helpful build hint');
      const route = await request(`${gatewayB.base}/some/route`);
      expect(route.status === 404 && route.json && route.json.error, 'SPA route 404 without dist');
      return null;
    });

    console.log('\n[2] GATEWAY_TOKEN auth');

    await test('health and dictionary stay public; /api/ai/* and /api/tts require the token', async () => {
      const health = await request(`${gatewayC.base}/api/health`);
      expect(health.status === 200, `health ${health.status}`);
      const dict = await request(`${gatewayC.base}/api/dictionary?source=wiktionary&word=serendipity`);
      expect(dict.status === 200, `dictionary ${dict.status}`);
      const noToken = await postJson(`${gatewayC.base}/api/ai/chat`, {
        providerId: 'custom',
        apiKey: SECRET_KEY,
        model: 'mock-model',
        baseUrl: `${mock.base}/openai/v1`,
        messages: [{ role: 'user', content: 'Hi' }],
      });
      expect(noToken.status === 401, `AI without token -> ${noToken.status}`);
      expect(noToken.headers.get('access-control-allow-origin') === '*', '401 should still carry CORS');
      expect(noToken.json && noToken.json.error && /Unauthorized/.test(noToken.json.error.message), '401 message');
      const wrong = await postJson(
        `${gatewayC.base}/api/ai/chat`,
        { providerId: 'custom', model: 'mock-model', baseUrl: `${mock.base}/openai/v1`, messages: [{ role: 'user', content: 'Hi' }] },
        { 'x-gateway-token': 'wrong-token' },
      );
      expect(wrong.status === 401, `AI with wrong token -> ${wrong.status}`);
      const ttsNoToken = await postJson(`${gatewayC.base}/api/tts`, { provider: 'edge', text: 'hello' });
      expect(ttsNoToken.status === 401, `TTS without token -> ${ttsNoToken.status}`);
      const preflight = await request(`${gatewayC.base}/api/ai/chat`, { method: 'OPTIONS' });
      expect(preflight.status === 204, `preflight with token configured -> ${preflight.status}`);
      const withToken = await postJson(
        `${gatewayC.base}/api/ai/chat`,
        { providerId: 'custom', model: 'mock-model', baseUrl: `${mock.base}/openai/v1`, messages: [{ role: 'user', content: 'Hi' }] },
        { 'x-gateway-token': TOKEN },
      );
      expect(withToken.status === 200 && withToken.json.text === 'Hello from mock', `AI with token -> ${withToken.status}`);
      return null;
    });

    console.log('\n[3] Allowlist / SSRF guard');

    await test('custom localhost baseUrl is rejected by default (400) and never fetched', async () => {
      const before = mock.state.requests.length;
      const r = await postJson(`${gatewayB.base}/api/ai/chat`, {
        providerId: 'custom',
        apiKey: SECRET_KEY,
        model: 'mock-model',
        baseUrl: `${mock.base}/openai/v1`,
        messages: [{ role: 'user', content: 'Hi' }],
      });
      expect(r.status === 400, `status ${r.status}`);
      expect(r.json && r.json.error && /not allowed/i.test(r.json.error.message), 'allowlist message');
      expect(mock.state.requests.length === before, 'mock upstream must not be called');
      return null;
    });

    await test('allowlist logic: known hosts OK; private/loopback/odd schemes rejected unless opted in', async () => {
      const strict = readConfig({});
      expect(!resolveAiBaseUrl('https://api.deepseek.com/v1', strict).error, 'deepseek host');
      expect(!resolveAiBaseUrl('https://api.openai.com/v1', strict).error, 'openai host');
      expect(!resolveAiBaseUrl('https://openrouter.ai/api/v1', strict).error, 'openrouter host');
      expect(!resolveAiBaseUrl('http://localhost:11434/v1', strict).error, 'ollama default');
      expect(!resolveAiBaseUrl('http://127.0.0.1:1234/v1', strict).error, 'lmstudio default');
      expect(resolveAiBaseUrl('http://127.0.0.1:18788/v1', strict).error, 'other localhost port must be rejected');
      expect(resolveAiBaseUrl('http://169.254.169.254/latest/meta-data', strict).error, 'metadata IP must be rejected');
      expect(resolveAiBaseUrl('http://10.0.0.5/v1', strict).error, 'private IP must be rejected');
      expect(resolveAiBaseUrl('file:///etc/passwd', strict).error, 'file scheme must be rejected');
      expect(resolveAiBaseUrl('https://user:pass@api.openai.com/v1', strict).error, 'credentials must be rejected');

      const extra = readConfig({ EXTRA_AI_HOSTS: '127.0.0.1:18788, mirror.example.test' });
      expect(!resolveAiBaseUrl('http://127.0.0.1:18788/v1', extra).error, 'EXTRA host:port should be allowed');
      expect(resolveAiBaseUrl('http://127.0.0.1:18789/v1', extra).error, 'other port on an EXTRA host:port should stay blocked');
      expect(!resolveAiBaseUrl('https://mirror.example.test/v1', extra).error, 'EXTRA hostname should be allowed');
      expect(parseExtraHosts('a.test, http://b.test:9000').has('b.test:9000'), 'parseExtraHosts');

      const open = readConfig({ ALLOW_CUSTOM_AI_HOSTS: '1' });
      expect(!resolveAiBaseUrl('http://127.0.0.1:18788/v1', open).error, 'flag should allow custom host');
      expect(resolveAiBaseUrl('file:///etc/passwd', open).error, 'flag must not allow non-http schemes');
      return null;
    });

    await test('chat URL builder: version segments, full endpoints and Anthropic base forms', async () => {
      expect(buildOpenAiChatUrl('https://api.deepseek.com').href === 'https://api.deepseek.com/v1/chat/completions', 'no version');
      expect(buildOpenAiChatUrl('https://api.deepseek.com/v1').href === 'https://api.deepseek.com/v1/chat/completions', 'v1');
      expect(buildOpenAiChatUrl('https://x.test/v1beta/openai').href === 'https://x.test/v1beta/openai/chat/completions', 'v1beta/openai');
      expect(buildOpenAiChatUrl('https://x.test/v1/chat/completions').href === 'https://x.test/v1/chat/completions', 'already complete');
      expect(buildAnthropicMessagesUrl('https://api.anthropic.com').href === 'https://api.anthropic.com/v1/messages', 'anthropic root');
      expect(buildAnthropicMessagesUrl('https://api.anthropic.com/v1').href === 'https://api.anthropic.com/v1/messages', 'anthropic v1');
      return null;
    });

    console.log('\n[4] /api/ai/chat — OpenAI-compatible (mock)');

    const baseOpenAi = {
      providerId: 'custom',
      apiKey: SECRET_KEY,
      model: 'mock-model',
      baseUrl: `${mock.base}/openai/v1`,
      system: 'You are a friendly English coach.',
      messages: [{ role: 'user', content: 'Say hello.' }],
    };
    const lastOpenAi = () => [...mock.state.requests].reverse().find((entry) => entry.path === '/openai/v1/chat/completions');

    await test('non-streaming -> { text, model, usage }; system prepended; key forwarded as Bearer', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, { ...baseOpenAi, stream: false, temperature: 0.5, maxTokens: 50 });
      expect(r.status === 200, `status ${r.status}: ${r.text.slice(0, 200)}`);
      expect(r.json.text === 'Hello from mock', `text=${r.json.text}`);
      expect(r.json.model === 'mock-model', 'model');
      expect(r.json.usage && r.json.usage.total_tokens === 12, 'usage');
      const seen = lastOpenAi();
      expect(seen.headers.authorization === `Bearer ${SECRET_KEY}`, 'Bearer key not forwarded');
      expect(seen.body.model === 'mock-model' && seen.body.stream === false, 'model/stream');
      expect(seen.body.messages[0].role === 'system' && seen.body.messages[0].content === baseOpenAi.system, 'system message');
      expect(seen.body.messages[1].role === 'user' && seen.body.messages[1].content === 'Say hello.', 'user message');
      expect(seen.body.temperature === 0.5 && seen.body.max_tokens === 50, 'temperature/max_tokens');
      expect(r.headers.get('cache-control') === 'no-store', 'AI JSON must not be cached');
      return null;
    });

    await test('streaming -> normalized SSE deltas, split chunks, reasoning ignored, ends with [DONE]', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, { ...baseOpenAi, stream: true });
      expect(r.status === 200, `status ${r.status}: ${r.text.slice(0, 200)}`);
      expect((r.headers.get('content-type') || '').includes('text/event-stream'), 'content-type');
      expect((r.headers.get('content-type') || '').includes('charset=utf-8'), 'charset');
      expect(r.headers.get('cache-control') === 'no-cache, no-transform', `cache-control=${r.headers.get('cache-control')}`);
      expect(r.headers.get('x-accel-buffering') === 'no', 'x-accel-buffering');
      const events = parseSse(r.text);
      expect(events.length > 0 && events[events.length - 1].done === true, 'missing terminal [DONE]');
      const deltas = events.filter((event) => event.data && typeof event.data.delta === 'string').map((event) => event.data.delta);
      expect(deltas.join('') === 'Hello, 世界!', `deltas=${JSON.stringify(deltas)}`);
      expect(!r.text.includes('hidden reasoning'), 'reasoning_content must be ignored');
      expect(r.text.includes('data: {"delta":"Hello"}'), 'delta event shape');
      expect(r.text.trimEnd().endsWith('data: [DONE]'), 'terminal [DONE] line');
      return null;
    });

    await test('streaming fallback: upstream that ignores stream:true (JSON) becomes one delta + [DONE]', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, { ...baseOpenAi, model: 'json-fallback', stream: true });
      expect(r.status === 200, `status ${r.status}`);
      const events = parseSse(r.text);
      const deltas = events.filter((event) => event.data && typeof event.data.delta === 'string').map((event) => event.data.delta);
      expect(deltas.join('') === 'Fallback JSON text', `deltas=${JSON.stringify(deltas)}`);
      expect(events[events.length - 1].done === true, 'missing [DONE]');
      return null;
    });

    await test('upstream 401 -> 502 JSON {error:{message,status}}; key redacted, never echoed', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, { ...baseOpenAi, model: 'error-model', stream: false });
      expect(r.status === 502, `status ${r.status}`);
      expect(r.json && r.json.error, 'error envelope');
      expect(r.json.error.status === 401, `error.status=${r.json.error.status}`);
      expect(r.json.error.message.startsWith('Provider error: '), 'prefix');
      expect(r.json.error.message.includes('[redacted]'), 'key should be redacted');
      expect(!r.text.includes(SECRET_KEY), 'raw key leaked in response');
      expect(r.json.error.message.includes('Incorrect API key provided'), 'provider message preserved');
      return null;
    });

    await test('upstream error for a stream request -> 502 JSON before SSE starts', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, { ...baseOpenAi, model: 'error-model', stream: true });
      expect(r.status === 502, `status ${r.status}`);
      expect((r.headers.get('content-type') || '').includes('application/json'), 'content-type');
      expect(r.json.error.status === 401, 'upstream status');
      return null;
    });

    await test('mid-stream error -> data: {"error":"..."} then [DONE]', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, { ...baseOpenAi, model: 'midstream-error', stream: true });
      expect(r.status === 200, `status ${r.status}`);
      const events = parseSse(r.text);
      expect(events.length >= 3, `events=${JSON.stringify(events)}`);
      const deltas = events.filter((event) => event.data && typeof event.data.delta === 'string').map((event) => event.data.delta);
      expect(deltas.join('') === 'Partial', `deltas=${JSON.stringify(deltas)}`);
      const errorEvent = events.find((event) => event.data && typeof event.data.error === 'string');
      expect(errorEvent && errorEvent.data.error.includes('overloaded upstream'), 'error event');
      expect(events[events.length - 1].done === true, 'missing terminal [DONE]');
      return null;
    });

    await test('socket drop mid-stream -> error event + [DONE] (no hang)', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, { ...baseOpenAi, model: 'socket-drop', stream: true });
      expect(r.status === 200, `status ${r.status}`);
      const events = parseSse(r.text);
      const deltas = events.filter((event) => event.data && typeof event.data.delta === 'string').map((event) => event.data.delta);
      expect(deltas.join('') === 'Before drop', `deltas=${JSON.stringify(deltas)}`);
      expect(events.some((event) => event.data && typeof event.data.error === 'string'), 'missing error event');
      expect(events[events.length - 1].done === true, 'missing [DONE]');
      return null;
    });

    await test('client disconnect aborts the upstream request', async () => {
      const controller = new AbortController();
      const res = await fetch(`${gatewayA.base}/api/ai/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...baseOpenAi, model: 'slow-stream', stream: true }),
        signal: controller.signal,
      });
      expect(res.status === 200, `status ${res.status}`);
      const reader = res.body.getReader();
      const first = await reader.read();
      expect(first.done === false && Buffer.from(first.value).toString('utf8').includes('first'), 'first delta');
      controller.abort();
      for (let i = 0; i < 30 && !mock.state.slowStreamClosed; i += 1) {
        // eslint-disable-next-line no-await-in-loop
        await sleep(50);
      }
      expect(mock.state.slowStreamClosed === true, 'gateway did not abort the upstream stream after client disconnect');
      return null;
    });

    await test('OpenRouter requests carry X-Title: LingoLoom', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, {
        ...baseOpenAi,
        providerId: 'openrouter',
        apiKey: 'sk-or-test-123456',
        baseUrl: `${mock.base}/openai/v1`,
      });
      expect(r.status === 200, `status ${r.status}: ${r.text.slice(0, 120)}`);
      const seen = lastOpenAi();
      expect(seen.headers['x-title'] === 'LingoLoom', 'missing X-Title');
      return null;
    });

    await test('OpenAI o-series: maxTokens -> max_completion_tokens, temperature omitted', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, {
        ...baseOpenAi,
        providerId: 'openai',
        model: 'o4-mini',
        temperature: 0.5,
        maxTokens: 50,
      });
      expect(r.status === 200, `status ${r.status}: ${r.text.slice(0, 120)}`);
      const seen = lastOpenAi();
      expect(seen.body.max_completion_tokens === 50, `max_completion_tokens=${seen.body.max_completion_tokens}`);
      expect(seen.body.max_tokens === undefined, 'max_tokens should not be sent to o-series models');
      expect(seen.body.temperature === undefined, 'temperature should be omitted for o-series models');
      return null;
    });

    await test('validation errors -> 400 JSON with useful messages', async () => {
      const cases = [
        [{ ...baseOpenAi, providerId: 'nope' }, /Unknown providerId/],
        [{ ...baseOpenAi, providerId: 'openai', apiKey: '' }, /API key is required/],
        [{ ...baseOpenAi, messages: [] }, /messages/],
        [{ ...baseOpenAi, providerId: 'custom', baseUrl: '' }, /baseUrl is required/],
        [{ ...baseOpenAi, baseUrl: 'ftp://example.test/v1' }, /http/],
        [{ ...baseOpenAi, temperature: 9 }, /temperature/],
        [{ ...baseOpenAi, maxTokens: -1 }, /maxTokens/],
      ];
      for (const [body, pattern] of cases) {
        // eslint-disable-next-line no-await-in-loop
        const r = await postJson(`${gatewayA.base}/api/ai/chat`, body);
        expect(r.status === 400, `${JSON.stringify(body).slice(0, 80)} -> ${r.status}`);
        expect(r.json && r.json.error && pattern.test(r.json.error.message), `message ${r.json && r.json.error && r.json.error.message}`);
      }
      return null;
    });

    await test('invalid JSON body -> 400 JSON (no stack trace)', async () => {
      const r = await request(`${gatewayA.base}/api/ai/chat`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"providerId": "custom", bad json',
      });
      expect(r.status === 400, `status ${r.status}`);
      expect(r.json && r.json.error && /Invalid JSON/.test(r.json.error.message), 'message');
      expect(!/at\s+\w+\s+\(/.test(r.text), 'stack trace leaked');
      return null;
    });

    console.log('\n[5] /api/ai/chat — native Anthropic (mock)');

    const baseAnthropic = {
      providerId: 'anthropic',
      apiKey: 'sk-ant-test-123456',
      model: 'claude-mock',
      baseUrl: `${mock.base}/anthropic`,
      system: 'Tu es un coach de français.',
      messages: [{ role: 'user', content: 'Dis bonjour.' }],
    };
    const lastAnthropic = () => [...mock.state.requests].reverse().find((entry) => entry.path === '/anthropic/v1/messages');

    await test('Anthropic non-streaming: native headers/body, joins content[].text, usage kept', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, { ...baseAnthropic, stream: false });
      expect(r.status === 200, `status ${r.status}: ${r.text.slice(0, 200)}`);
      expect(r.json.text === 'Bonjour le monde', `text=${r.json.text}`);
      expect(r.json.model === 'claude-mock', 'model');
      expect(r.json.usage && r.json.usage.output_tokens === 4, 'usage');
      const seen = lastAnthropic();
      expect(seen.headers['x-api-key'] === baseAnthropic.apiKey, 'x-api-key');
      expect(seen.headers['anthropic-version'] === '2023-06-01', 'anthropic-version');
      expect(!seen.headers.authorization, 'Anthropic must not get a Bearer header');
      expect(seen.body.system === baseAnthropic.system, 'top-level system');
      expect(seen.body.max_tokens === 700, `default max_tokens=${seen.body.max_tokens}`);
      expect(Array.isArray(seen.body.messages) && seen.body.messages.length === 1 && seen.body.messages[0].role === 'user', 'messages');
      expect(seen.body.stream === false, 'stream');
      return null;
    });

    await test('Anthropic streaming: content_block_delta text only, thinking ignored, [DONE]', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, { ...baseAnthropic, stream: true });
      expect(r.status === 200, `status ${r.status}: ${r.text.slice(0, 200)}`);
      expect((r.headers.get('content-type') || '').includes('text/event-stream'), 'content-type');
      const events = parseSse(r.text);
      const deltas = events.filter((event) => event.data && typeof event.data.delta === 'string').map((event) => event.data.delta);
      expect(deltas.join('') === 'Bonjour le monde', `deltas=${JSON.stringify(deltas)}`);
      expect(!r.text.includes('secret thoughts'), 'thinking_delta must be ignored');
      expect(events[events.length - 1].done === true, 'missing [DONE]');
      return null;
    });

    await test('Anthropic: system-role messages are lifted out of messages; maxTokens maps to max_tokens', async () => {
      const r = await postJson(`${gatewayA.base}/api/ai/chat`, {
        ...baseAnthropic,
        system: 'Top system.',
        messages: [
          { role: 'system', content: 'Inline system.' },
          { role: 'user', content: 'Salut' },
        ],
        maxTokens: 123,
      });
      expect(r.status === 200, `status ${r.status}`);
      const seen = lastAnthropic();
      expect(seen.body.system === 'Top system.\n\nInline system.', `system=${seen.body.system}`);
      expect(seen.body.max_tokens === 123, 'max_tokens');
      expect(seen.body.messages.length === 1 && seen.body.messages[0].role === 'user', 'system removed from messages');
      return null;
    });

    console.log('\n[6] /api/tts');

    await test('TTS validation: unknown provider, empty text, >1800 chars -> 400', async () => {
      const cases = [
        [{ provider: 'nope', text: 'hello' }, /provider/i],
        [{ provider: 'edge', text: '' }, /text/i],
        [{ provider: 'edge', text: '   ' }, /text/i],
        [{ provider: 'edge', text: 'a'.repeat(1801) }, /1800/],
        [{ provider: 'edge' }, /text/i],
      ];
      for (const [body, pattern] of cases) {
        // eslint-disable-next-line no-await-in-loop
        const r = await postJson(`${gatewayA.base}/api/tts`, body);
        expect(r.status === 400, `${JSON.stringify(body).slice(0, 60)} -> ${r.status}`);
        expect(r.json && r.json.error && pattern.test(r.json.error.message), `message: ${r.json && r.json.error && r.json.error.message}`);
      }
      return null;
    });

    await test('edge TTS -> real MP3 bytes (audio/mpeg, cache header)', async () => {
      const r = await postJson(`${gatewayA.base}/api/tts`, {
        provider: 'edge',
        text: 'Hello from LingoLoom. This is a short pronunciation test.',
        voice: 'en-US-AvaMultilingualNeural',
        lang: 'en',
        rate: 1.0,
        slow: false,
      });
      if (r.status === 503 && /edge-tts synthesis failed|network/i.test(r.text)) {
        return skip(`Edge TTS unreachable from this network: ${r.json && r.json.error && r.json.error.message}`);
      }
      expect(r.status === 200, `status ${r.status}: ${r.text.slice(0, 200)}`);
      expect(r.headers.get('content-type') === 'audio/mpeg', `content-type=${r.headers.get('content-type')}`);
      expect(r.headers.get('cache-control') === 'public, max-age=86400', 'cache-control');
      expect(r.buffer.length > 2000, `only ${r.buffer.length} bytes`);
      const isMp3 = r.buffer.subarray(0, 3).toString('latin1') === 'ID3' || (r.buffer[0] === 0xff && (r.buffer[1] & 0xe0) === 0xe0);
      expect(isMp3, `not MP3: ${r.buffer.subarray(0, 8).toString('hex')}`);
      return null;
    });

    await test('espeak: audio/wav when installed, otherwise clear 503 mentioning espeak', async () => {
      const r = await postJson(`${gatewayA.base}/api/tts`, { provider: 'espeak', text: 'Hello from LingoLoom.', lang: 'en', rate: 1.0 });
      if (r.status === 200) {
        expect(r.headers.get('content-type') === 'audio/wav', `content-type=${r.headers.get('content-type')}`);
        expect(r.buffer.length > 100, 'wav size');
        return { skip: 'espeak-ng is installed here; WAV path returned 200 (verified)' };
      }
      expect(r.status === 503, `status ${r.status}: ${r.text.slice(0, 200)}`);
      expect(/espeak/i.test(r.json.error.message), `message=${r.json.error.message}`);
      return null;
    });

    await test('missing Python interpreter -> 503 with actionable message', async () => {
      const r = await postJson(`${gatewayD.base}/api/tts`, { provider: 'edge', text: 'hello' });
      expect(r.status === 503, `status ${r.status}: ${r.text.slice(0, 200)}`);
      expect(/no Python interpreter found/i.test(r.json.error.message), `message=${r.json.error.message}`);
      expect(r.json.error.message.includes('PYTHON_BIN'), 'should mention PYTHON_BIN');
      return null;
    });

    console.log('\n[7] /api/dictionary');

    await test('dictionaryapi.dev (live): serendipity normalized', async () => {
      const r = await request(`${gatewayA.base}/api/dictionary?source=dictionaryapi&word=serendipity&lang=en`);
      if (r.status === 502 || r.status === 504) return skip(`dictionaryapi.dev unreachable: ${r.json && r.json.error && r.json.error.message}`);
      expect(r.status === 200, `status ${r.status}: ${r.text.slice(0, 200)}`);
      expect(r.json.source === 'dictionaryapi' && r.json.word === 'serendipity', 'source/word');
      expect(typeof r.json.phonetic === 'string' && r.json.phonetic.length > 0, 'phonetic');
      expect(Array.isArray(r.json.entries) && r.json.entries.length > 0, 'entries');
      const noun = r.json.entries.find((entry) => entry.partOfSpeech === 'noun');
      expect(noun && noun.definitions.length > 0, 'noun definitions');
      expect(typeof noun.definitions[0].definition === 'string' && noun.definitions[0].definition.length > 10, 'definition text');
      return null;
    });

    await test('Wiktionary (mock upstream): normalized, HTML stripped, UA + path checked', async () => {
      const before = mock.state.requests.length;
      const r = await request(`${gatewayA.base}/api/dictionary?source=wiktionary&word=serendipity&lang=en`);
      expect(r.status === 200, `status ${r.status}: ${r.text.slice(0, 200)}`);
      expect(r.json.source === 'wiktionary' && r.json.word === 'serendipity', 'source/word');
      expect(r.json.entries.length === 1 && r.json.entries[0].partOfSpeech === 'Noun', 'entries');
      const defs = r.json.entries[0].definitions;
      expect(defs.length === 2, `definitions=${defs.length}`);
      expect(defs[0].definition === 'The occurrence of events by chance in a happy or beneficial way.', 'definition text');
      expect(defs[0].example === 'a fortunate stroke of serendipity & more', `example=${defs[0].example}`);
      expect(!/[<>]/.test(JSON.stringify(r.json)), 'HTML leaked');
      const seen = mock.state.requests.slice(before).find((entry) => entry.path.includes('/wiktionary/'));
      expect(seen && /^LingoLoom\/0\.1/.test(seen.headers['user-agent'] || ''), `user-agent=${seen && seen.headers['user-agent']}`);
      expect(seen.path === '/wiktionary/api/rest_v1/page/definition/serendipity', `path=${seen.path}`);
      return null;
    });

    await test('Wiktionary: language preference (lang=es vs lang=en) and fallbacks', async () => {
      const es = await request(`${gatewayA.base}/api/dictionary?source=wiktionary&word=hola&lang=es`);
      expect(es.status === 200, `es status ${es.status}`);
      expect(es.json.entries[0].partOfSpeech === 'Interjection', 'es language key should be preferred');
      expect(es.json.entries[0].definitions[0].definition === 'A greeting: hello.', 'es definition');
      expect(es.json.entries[0].definitions[0].example === '¡Hola! & welcome', `es example=${es.json.entries[0].definitions[0].example}`);
      const en = await request(`${gatewayA.base}/api/dictionary?source=wiktionary&word=hola&lang=en`);
      expect(en.status === 200 && en.json.entries[0].partOfSpeech === 'Noun', 'en language key');
      const fallback = await request(`${gatewayA.base}/api/dictionary?source=wiktionary&word=hola&lang=fr`);
      expect(fallback.status === 200 && fallback.json.entries[0].partOfSpeech === 'Noun', 'fallback to en');
      return null;
    });

    await test('dictionary errors: 404 upstream -> 404, missing/long word -> 400, bad source -> 400', async () => {
      const missing = await request(`${gatewayA.base}/api/dictionary?source=wiktionary&word=missingword`);
      expect(missing.status === 404, `missing status ${missing.status}`);
      expect(missing.json && missing.json.error && missing.json.error.message, '404 JSON');
      const noWord = await request(`${gatewayA.base}/api/dictionary?source=dictionaryapi`);
      expect(noWord.status === 400, `no word status ${noWord.status}`);
      const longWord = await request(`${gatewayA.base}/api/dictionary?source=dictionaryapi&word=${'a'.repeat(81)}`);
      expect(longWord.status === 400, `long word status ${longWord.status}`);
      const badSource = await request(`${gatewayA.base}/api/dictionary?source=oxford&word=test`);
      expect(badSource.status === 400, `bad source status ${badSource.status}`);
      return null;
    });

    await test('normalizers: HTML entities, dictionaryapi merging, Wiktionary empty -> null', async () => {
      expect(stripHtml('<a href="/x">Hi</a> &amp; <b>bye</b>') === 'Hi & bye', 'stripHtml');
      expect(decodeHtmlEntities('&#x4e16;&#30028; &lt;3') === '世界 <3', 'decodeHtmlEntities');
      const dict = normalizeDictionaryApi(
        [
          { word: 'x', phonetic: '/x/', meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'one', example: 'ex' }] }] },
          { word: 'x', meanings: [{ partOfSpeech: 'noun', definitions: [{ definition: 'two' }] }, { partOfSpeech: 'verb', definitions: [{ definition: 'three' }] }] },
        ],
        'x',
      );
      expect(dict.entries.length === 2 && dict.entries[0].definitions.length === 2, 'merge by part of speech');
      expect(dict.entries[0].definitions[0].example === 'ex', 'example kept');
      expect(normalizeDictionaryApi({}, 'x') === null, 'bad dictionaryapi payload');
      expect(normalizeWiktionary({}, 'x', 'en') === null, 'empty wiktionary payload');
      expect(normalizeWiktionary({ en: [{ partOfSpeech: 'Noun', definitions: [] }] }, 'x', 'en') === null, 'no definitions');
      return null;
    });

    console.log('\n[8] Logging hygiene');

    await test('gateway logs never contain API keys or the gateway token', async () => {
      const logs = `${gatewayA.logs()}\n${gatewayB.logs()}\n${gatewayC.logs()}\n${gatewayD.logs()}`;
      expect(!logs.includes(SECRET_KEY), 'API key found in gateway logs');
      expect(!logs.includes('sk-ant-test-123456'), 'Anthropic key found in gateway logs');
      expect(!logs.includes('sk-or-test-123456'), 'OpenRouter key found in gateway logs');
      expect(!logs.includes(TOKEN), 'gateway token found in logs');
      return null;
    });
  } finally {
    await Promise.all(gateways.map((gateway) => stopGateway(gateway)));
    await new Promise((resolve) => mock.server.close(resolve));
    await fsp.rm(tmpRoot, { recursive: true, force: true }).catch(() => {});
  }

  console.log(`\nSummary: ${passed} passed, ${failed} failed, ${skipped} skipped`);
  if (failed > 0) {
    console.log('Failures:');
    for (const result of results.filter((entry) => entry.status === 'FAIL')) {
      console.log(`  - ${result.name}: ${result.error}`);
    }
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('smoke test crashed:', err);
  process.exitCode = 1;
});
