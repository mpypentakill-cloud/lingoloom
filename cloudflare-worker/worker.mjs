/**
 * LingoLoom × Ant Digital DTMaaS — minimal Cloudflare Worker gateway.
 *
 * Why this exists: maas-api.antdigital.com does not send CORS headers, so a
 * browser on GitHub Pages cannot call it directly. This Worker is a tiny
 * server-side relay that implements LingoLoom's /api/health + /api/ai/chat
 * gateway contract, normalises OpenAI SSE into LingoLoom's `{delta}` SSE, and
 * adds CORS. It is deliberately limited to the Ant Digital host (not an open
 * proxy) and never stores or logs API keys or prompts.
 *
 * Deploy: see ./README.md (`npx wrangler deploy`). Optional secret:
 *   wrangler secret put GATEWAY_TOKEN
 */

const ANT_BASE = 'https://maas-api.antdigital.com/v1';
const ANT_HOST = 'maas-api.antdigital.com';
const MAX_BODY_BYTES = 2 * 1024 * 1024;
const UPSTREAM_TIMEOUT_MS = 120_000;

export const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, OPTIONS',
  'access-control-allow-headers': 'Content-Type, Authorization, X-Gateway-Token, X-Requested-With',
  'access-control-max-age': '86400',
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function preflight() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

function errorResponse(status, message, extra = {}) {
  return json({ error: { message, ...extra } }, status);
}

function textFromContent(content) {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && typeof part === 'object' && typeof part.text === 'string' ? part.text : ''))
      .join('');
  }
  return '';
}

/** Text delta from one OpenAI-compatible SSE payload. Reasoning fields are ignored. */
export function extractOpenAiDelta(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : undefined;
  if (!choice || typeof choice !== 'object') return '';
  if (choice.delta && typeof choice.delta === 'object') {
    const delta = textFromContent(choice.delta.content);
    if (delta) return delta;
  }
  // Some gateways ignore stream:true and put a full message in each event.
  if (choice.message && typeof choice.message === 'object') {
    return textFromContent(choice.message.content);
  }
  return '';
}

/** Extract a non-streaming assistant message from an OpenAI-compatible JSON body. */
export function extractOpenAiMessage(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const choice = Array.isArray(payload.choices) ? payload.choices[0] : undefined;
  if (!choice || typeof choice !== 'object') return '';
  return textFromContent(choice.message?.content);
}

function upstreamErrorMessage(status, rawText) {
  const fallback = rawText ? rawText.replace(/\s+/g, ' ').trim().slice(0, 400) : `HTTP ${status}`;
  try {
    const payload = JSON.parse(rawText);
    const message =
      payload?.error?.message ??
      (typeof payload?.error === 'string' ? payload.error : undefined) ??
      payload?.message ??
      payload?.detail;
    if (typeof message === 'string' && message.trim()) return message.trim().slice(0, 400);
  } catch {
    // not JSON — keep the plain text
  }
  return fallback;
}

/** Validate + build the upstream request plan. Exported for tests. */
export function planAntRequest(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    return { error: 'Request body must be a JSON object.' };
  }
  let base = '';
  if (body.providerId === 'antdigital') {
    base = ANT_BASE;
  } else if (body.providerId === 'custom' && typeof body.baseUrl === 'string') {
    try {
      const parsed = new URL(body.baseUrl);
      if (parsed.protocol === 'https:' && parsed.hostname.toLowerCase() === ANT_HOST) {
        base = body.baseUrl.replace(/\/+$/, '');
      }
    } catch {
      // fall through to the error below
    }
  }
  if (!base) {
    return {
      error: 'This gateway only proxies Ant Digital DTMaaS (providerId "antdigital", or a custom base URL on maas-api.antdigital.com).',
    };
  }
  const model = typeof body.model === 'string' ? body.model.trim() : '';
  if (!model) return { error: 'model is required.' };

  const messages = [];
  if (Array.isArray(body.messages)) {
    for (const message of body.messages) {
      if (!message || typeof message !== 'object') continue;
      if (message.role !== 'system' && message.role !== 'user' && message.role !== 'assistant') continue;
      const content = textFromContent(message.content);
      if (content.trim()) messages.push({ role: message.role, content });
    }
  }
  if (typeof body.system === 'string' && body.system.trim() && !messages.some((m) => m.role === 'system')) {
    messages.unshift({ role: 'system', content: body.system });
  }
  if (messages.length === 0) return { error: 'messages must contain at least one non-empty message.' };

  const stream = Boolean(body.stream);
  const payload = {
    model,
    messages,
    stream,
    max_tokens: Number.isFinite(body.maxTokens) ? Math.max(1, Math.min(32_768, Math.trunc(body.maxTokens))) : 700,
  };
  if (Number.isFinite(body.temperature)) {
    payload.temperature = Math.max(0, Math.min(2, body.temperature));
  }
  return {
    base,
    model,
    stream,
    apiKey: typeof body.apiKey === 'string' ? body.apiKey.trim() : '',
    upstreamUrl: `${base}/chat/completions`,
    payload,
  };
}

function sseFrame(payload) {
  return `data: ${JSON.stringify(payload)}\n\n`;
}

async function relayStream(upstream, model) {
  const contentType = (upstream.headers.get('content-type') || '').toLowerCase();
  const reader = upstream.body?.getReader();
  if (!reader) {
    return errorResponse(502, 'Upstream returned an empty stream.', { status: upstream.status });
  }
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();

  // Some OpenAI-compatible gateways ignore stream:true and return plain JSON.
  if (!contentType.includes('text/event-stream')) {
    let raw = '';
    try {
      const { value, done } = await reader.read();
      raw = done ? '' : decoder.decode(value, { stream: true });
      // A JSON response can be larger than one chunk; keep reading.
      if (!done) {
        while (true) {
          const next = await reader.read();
          if (next.done) break;
          raw += decoder.decode(next.value, { stream: true });
        }
      }
    } catch (error) {
      return errorResponse(502, `Upstream response error: ${error?.message || 'read failed'}`);
    }
    let text = '';
    try {
      text = extractOpenAiMessage(JSON.parse(raw));
    } catch {
      // fall through
    }
    if (!text) return errorResponse(502, 'Upstream returned no readable text.');
    const body = new ReadableStream({
      start(controller) {
        controller.enqueue(encoder.encode(sseFrame({ delta: text })));
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    return new Response(body, {
      status: 200,
      headers: {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-cache, no-transform',
        'x-accel-buffering': 'no',
        ...CORS_HEADERS,
      },
    });
  }

  const body = new ReadableStream({
    async start(controller) {
      let buffer = '';
      let finished = false;
      const send = (payload) => {
        if (finished) return;
        controller.enqueue(encoder.encode(sseFrame(payload)));
      };
      const done = () => {
        if (finished) return;
        finished = true;
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      };
      const handleLine = (rawLine) => {
        const line = rawLine.replace(/\r$/, '');
        if (!line.startsWith('data:')) return;
        const data = line.slice(5).trim();
        if (!data || finished) return;
        if (data === '[DONE]') {
          done();
          return;
        }
        let payload;
        try {
          payload = JSON.parse(data);
        } catch {
          return;
        }
        if (payload?.error) {
          const message =
            typeof payload.error === 'string'
              ? payload.error
              : payload.error?.message || 'Upstream stream error';
          send({ error: String(message).slice(0, 400) });
          done();
          return;
        }
        const delta = extractOpenAiDelta(payload);
        if (delta) send({ delta });
      };
      try {
        while (true) {
          const { value, done: readerDone } = await reader.read();
          if (readerDone) break;
          buffer += decoder.decode(value, { stream: true });
          let newline;
          while ((newline = buffer.indexOf('\n')) >= 0) {
            const line = buffer.slice(0, newline);
            buffer = buffer.slice(newline + 1);
            handleLine(line);
            if (finished) break;
          }
          if (finished) break;
        }
        if (!finished) {
          buffer += decoder.decode();
          if (buffer) handleLine(buffer);
        }
        if (!finished) {
          // Upstream ended without [DONE]; finish cleanly.
          done();
        }
      } catch (error) {
        if (!finished) {
          send({ error: `Upstream stream error: ${String(error?.message || error).slice(0, 300)}` });
          done();
        }
      }
    },
    cancel() {
      try {
        reader.cancel();
      } catch {
        // ignore
      }
    },
  });

  return new Response(body, {
    status: 200,
    headers: {
      'content-type': 'text/event-stream; charset=utf-8',
      'cache-control': 'no-cache, no-transform',
      'x-accel-buffering': 'no',
      ...CORS_HEADERS,
    },
  });
}

async function handleChat(request, env) {
  if (request.method !== 'POST') {
    return errorResponse(405, 'Use POST for /api/ai/chat.');
  }
  const configuredToken = (env?.GATEWAY_TOKEN || '').trim();
  if (configuredToken) {
    const supplied = (request.headers.get('x-gateway-token') || '').trim();
    if (supplied !== configuredToken) {
      return errorResponse(401, 'Invalid or missing gateway token.');
    }
  }
  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return errorResponse(413, 'Request body is too large (max 2 MB).');
  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return errorResponse(400, 'Request body must be valid JSON.');
  }
  const plan = planAntRequest(body);
  if (plan.error) return errorResponse(400, plan.error);

  const headers = {
    'content-type': 'application/json',
    accept: plan.stream ? 'text/event-stream' : 'application/json',
  };
  if (plan.apiKey) headers.authorization = `Bearer ${plan.apiKey}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  let upstream;
  try {
    upstream = await fetch(plan.upstreamUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(plan.payload),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    const aborted = error?.name === 'AbortError';
    return errorResponse(
      504,
      aborted ? 'Upstream timed out after 120 seconds.' : `Upstream request failed: ${String(error?.message || error).slice(0, 200)}`,
    );
  }
  clearTimeout(timer);

  if (!upstream.ok) {
    const rawError = await upstream.text().catch(() => '');
    return errorResponse(502, `Provider error: ${upstreamErrorMessage(upstream.status, rawError)}`, {
      status: upstream.status,
    });
  }

  if (plan.stream) return relayStream(upstream, plan.model);

  let payload;
  try {
    payload = await upstream.json();
  } catch {
    return errorResponse(502, 'Upstream returned invalid JSON.');
  }
  const text = extractOpenAiMessage(payload);
  if (!text) {
    return errorResponse(502, 'Upstream returned no assistant text (the model may have used all tokens on reasoning).');
  }
  const result = { text, model: typeof payload.model === 'string' ? payload.model : plan.model };
  if (payload.usage && typeof payload.usage === 'object') result.usage = payload.usage;
  return json(result);
}

export default {
  async fetch(request, env = {}) {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return preflight();

    if (url.pathname === '/api/health' || url.pathname === '/api') {
      if (request.method !== 'GET') return errorResponse(405, 'Use GET.');
      if (url.pathname === '/api/health') {
        return json({
          ok: true,
          service: 'lingoloom-gateway',
          version: 'worker-0.1.0',
          features: { ai: true, tts: [], dictionary: [] },
        });
      }
      return json({
        service: 'lingoloom-gateway',
        version: 'worker-0.1.0',
        scope: 'Ant Digital DTMaaS only',
        endpoints: ['GET /api/health', 'POST /api/ai/chat'],
      });
    }

    if (url.pathname === '/api/ai/chat') return handleChat(request, env);

    return errorResponse(404, 'Not found. This Worker only implements /api/health and /api/ai/chat for Ant Digital DTMaaS.');
  },
};
