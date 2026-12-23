// Dependency-free tests for the Ant Digital Cloudflare Worker gateway.
// Run: node cloudflare-worker/test-worker.mjs
import assert from 'node:assert/strict';
import worker, { extractOpenAiDelta, planAntRequest } from './worker.mjs';

const realFetch = globalThis.fetch;
let upstreamCalls = [];

function mockFetch(handler) {
  globalThis.fetch = async (url, init = {}) => {
    upstreamCalls.push({ url: String(url), init, body: init.body ? JSON.parse(init.body) : null });
    return handler(url, init);
  };
}

const enc = new TextEncoder();
const jsonResponse = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function request(path, init = {}) {
  return new Request(`https://lingoloom-ant.example${path}`, init);
}

function chatBody(overrides = {}) {
  return {
    providerId: 'antdigital',
    apiKey: 'sk-test-secret',
    model: 'qwen3.6-plus',
    messages: [{ role: 'user', content: 'Hello' }],
    stream: false,
    ...overrides,
  };
}

let passed = 0;
async function check(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    console.error(`  ✗ ${name}`);
    console.error(error);
    process.exitCode = 1;
  }
}

console.log('Cloudflare Worker gateway tests');

await check('OPTIONS returns CORS 204', async () => {
  const res = await worker.fetch(request('/api/ai/chat', { method: 'OPTIONS', headers: { Origin: 'https://mpypentakill-cloud.github.io' } }), {});
  assert.equal(res.status, 204);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  assert.equal(res.headers.get('access-control-allow-methods'), 'GET, POST, OPTIONS');
});

await check('health endpoint matches the LingoLoom gateway contract', async () => {
  const res = await worker.fetch(request('/api/health'), {});
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.service, 'lingoloom-gateway');
  assert.equal(body.features.ai, true);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
});

await check('token is enforced when GATEWAY_TOKEN is configured', async () => {
  const env = { GATEWAY_TOKEN: 'gateway-secret' };
  const noToken = await worker.fetch(request('/api/ai/chat', { method: 'POST', body: JSON.stringify(chatBody()) }), env);
  assert.equal(noToken.status, 401);
  const badToken = await worker.fetch(
    request('/api/ai/chat', { method: 'POST', headers: { 'x-gateway-token': 'wrong' }, body: JSON.stringify(chatBody()) }),
    env,
  );
  assert.equal(badToken.status, 401);
  mockFetch(async () => jsonResponse({ model: 'qwen3.6-plus', choices: [{ message: { content: 'OK' } }] }));
  const goodToken = await worker.fetch(
    request('/api/ai/chat', { method: 'POST', headers: { 'x-gateway-token': 'gateway-secret' }, body: JSON.stringify(chatBody()) }),
    env,
  );
  assert.equal(goodToken.status, 200);
  assert.equal((await goodToken.json()).text, 'OK');
  globalThis.fetch = realFetch;
});

await check('planner restricts requests to Ant Digital and keeps system prompts', async () => {
  assert.ok(planAntRequest(chatBody()).error === undefined);
  assert.match(planAntRequest(chatBody({ providerId: 'deepseek' })).error, /Ant Digital/);
  assert.match(planAntRequest(chatBody({ providerId: 'custom', baseUrl: 'https://evil.example/v1' })).error, /Ant Digital/);
  assert.ok(planAntRequest(chatBody({ providerId: 'custom', baseUrl: 'https://maas-api.antdigital.com/v1' })).upstreamUrl === 'https://maas-api.antdigital.com/v1/chat/completions');
  const plan = planAntRequest(chatBody({ system: 'You are Tilly.' }));
  assert.equal(plan.payload.messages[0].role, 'system');
  assert.equal(plan.payload.messages[0].content, 'You are Tilly.');
  assert.equal(plan.payload.messages[1].content, 'Hello');
});

await check('non-stream request relays Ant JSON and does not leak the key', async () => {
  mockFetch(async () =>
    jsonResponse({
      model: 'qwen3.6-plus',
      choices: [{ message: { content: 'Hello from Ant', reasoning: 'hidden' } }],
      usage: { total_tokens: 7 },
    }),
  );
  const res = await worker.fetch(
    request('/api/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json', Origin: 'https://mpypentakill-cloud.github.io' },
      body: JSON.stringify(chatBody({ system: 'You are Tilly.' })),
    }),
    {},
  );
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const body = await res.json();
  assert.equal(body.text, 'Hello from Ant');
  assert.equal(body.model, 'qwen3.6-plus');
  assert.equal(body.usage.total_tokens, 7);
  const call = upstreamCalls.at(-1);
  assert.equal(call.url, 'https://maas-api.antdigital.com/v1/chat/completions');
  assert.equal(call.init.headers.authorization, 'Bearer sk-test-secret');
  assert.equal(call.body.model, 'qwen3.6-plus');
  assert.equal(call.body.messages[0].role, 'system');
  assert.equal(call.body.stream, false);
  assert.ok(!JSON.stringify(body).includes('sk-test-secret'));
});

await check('stream request normalizes split OpenAI SSE chunks and ignores reasoning', async () => {
  mockFetch(async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"reasoning":"internal reasoning"}}]}\n\n'));
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"Hel"}}]}\n\n'));
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"lo"}}]}\n\n'));
        controller.enqueue(enc.encode('data: [DONE]\n\n'));
        controller.close();
      },
    });
    return new Response(stream, { headers: { 'content-type': 'text/event-stream; charset=utf-8' } });
  });
  const res = await worker.fetch(
    request('/api/ai/chat', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(chatBody({ stream: true })),
    }),
    {},
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/event-stream/);
  assert.equal(res.headers.get('access-control-allow-origin'), '*');
  const text = await res.text();
  assert.ok(text.includes('data: {"delta":"Hel"}'));
  assert.ok(text.includes('data: {"delta":"lo"}'));
  assert.ok(text.includes('data: [DONE]'));
  assert.ok(!text.includes('internal reasoning'));
  assert.ok(!text.includes('"reasoning"'));
});

await check('stream request handles a chunk boundary inside one SSE event', async () => {
  mockFetch(async () => {
    const stream = new ReadableStream({
      start(controller) {
        controller.enqueue(enc.encode('data: {"choices":[{"delta":{"content":"A'));
        controller.enqueue(enc.encode('B"}}]}\n\ndata: [DONE]\n\n'));
        controller.close();
      },
    });
    return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
  });
  const res = await worker.fetch(
    request('/api/ai/chat', { method: 'POST', body: JSON.stringify(chatBody({ stream: true })) }),
    {},
  );
  const text = await res.text();
  assert.ok(text.includes('data: {"delta":"AB"}'));
});

await check('stream request handles a JSON fallback from an upstream that ignores stream:true', async () => {
  mockFetch(async () => jsonResponse({ model: 'm', choices: [{ message: { content: 'Fallback text' } }] }));
  const res = await worker.fetch(
    request('/api/ai/chat', { method: 'POST', body: JSON.stringify(chatBody({ stream: true })) }),
    {},
  );
  const text = await res.text();
  assert.match(text, /"delta":"Fallback text"/);
  assert.ok(text.includes('data: [DONE]'));
});

await check('upstream 401 becomes a 502 Provider error with the upstream message', async () => {
  mockFetch(async () =>
    new Response(JSON.stringify({ error: { message: 'Invalid API key: apikey not registered' } }), {
      status: 401,
      headers: { 'content-type': 'application/json' },
    }),
  );
  const res = await worker.fetch(
    request('/api/ai/chat', { method: 'POST', body: JSON.stringify(chatBody()) }),
    {},
  );
  assert.equal(res.status, 502);
  const body = await res.json();
  assert.match(body.error.message, /Provider error: Invalid API key: apikey not registered/);
  assert.equal(body.error.status, 401);
  assert.ok(!JSON.stringify(body).includes('sk-test-secret'));
});

await check('empty assistant text (reasoning-only answer) becomes a clear 502', async () => {
  mockFetch(async () => jsonResponse({ choices: [{ message: { content: null, reasoning: 'only reasoning' } }] }));
  const res = await worker.fetch(
    request('/api/ai/chat', { method: 'POST', body: JSON.stringify(chatBody()) }),
    {},
  );
  assert.equal(res.status, 502);
  assert.match((await res.json()).error.message, /no assistant text/);
});

await check('non-Ant provider and non-POST requests are rejected', async () => {
  assert.equal((await worker.fetch(request('/api/ai/chat', { method: 'POST', body: JSON.stringify(chatBody({ providerId: 'openai' })) }), {})).status, 400);
  assert.equal((await worker.fetch(request('/api/ai/chat', { method: 'GET' }), {})).status, 405);
  assert.equal((await worker.fetch(request('/nope'), {})).status, 404);
});

await check('delta extractor handles string and multimodal content', async () => {
  assert.equal(extractOpenAiDelta({ choices: [{ delta: { content: 'Hi' } }] }), 'Hi');
  assert.equal(extractOpenAiDelta({ choices: [{ delta: { content: [{ type: 'text', text: 'A' }, { type: 'text', text: 'B' }] } }] }), 'AB');
  assert.equal(extractOpenAiDelta({ choices: [{ delta: { reasoning: 'ignore' } }] }), '');
});

globalThis.fetch = realFetch;
if (process.exitCode) {
  console.error('Some Worker tests failed.');
} else {
  console.log(`\n${passed} Worker checks passed.`);
}
