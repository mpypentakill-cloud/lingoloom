# Cloudflare Worker gateway (Ant Digital DTMaaS, browser-CORS friendly)

This is a **minimal self-hosted gateway** for the one thing GitHub Pages cannot
do by itself: call `https://maas-api.antdigital.com/v1` from a browser. The Ant
endpoint does not return CORS headers, so the request is blocked by the browser
before it reaches Ant.

The Worker:

- implements LingoLoom's `GET /api/health` + `POST /api/ai/chat` gateway contract;
- adds CORS headers and answers `OPTIONS` preflight;
- normalises Ant's OpenAI SSE into `data: {"delta":"..."}` / `[DONE]`;
- only proxies **Ant Digital DTMaaS** (`antdigital` provider, or a custom base
  URL whose host is exactly `maas-api.antdigital.com`) — it is not an open proxy;
- never stores or logs API keys or prompts;
- optionally requires `x-gateway-token` (set the `GATEWAY_TOKEN` secret);
- does **not** implement TTS or dictionary routes. LingoLoom will fall back to
  browser speech and local/online dictionary lookup.

> **Important:** a gateway fixes CORS only. Your Ant API Key must still be a
> valid, registered key. `401 Invalid API key: apikey not registered` means the
> key is not active on Ant's side; regenerate it at
> <https://maas.antdigital.com/>. The gateway does not and cannot bypass that.

## Deploy (free Cloudflare account, ~2 minutes)

```bash
cd cloudflare-worker
npx wrangler login          # opens the browser once; free account is enough
npx wrangler deploy         # prints https://lingoloom-ant-gateway.<subdomain>.workers.dev
```

Optional shared secret (recommended if you share the URL publicly):

```bash
npx wrangler secret put GATEWAY_TOKEN
# paste a long random string when prompted
```

Then in LingoLoom (**Settings → AI models**):

1. Provider: **蚂蚁数科 DTMaaS** (or `antdigital`);
2. API Key: your **valid** Ant key;
3. Model: `qwen3.6-plus` (or `lingdt-3.0-flash`, or whatever your console offers);
4. **Gateway URL**: the `https://…workers.dev` URL printed by Wrangler;
5. Gateway token: the secret, if you set one;
6. Click **Check gateway** (should show “gateway found”) → **Test connection**.

No `EXTRA_AI_HOSTS` setting is needed: the Worker always talks to the fixed Ant
host.

### Deploy via the Cloudflare dashboard instead

1. Cloudflare dashboard → **Workers & Pages → Create → Worker**;
2. replace the starter code with `worker.mjs`;
3. Deploy; open the Worker URL + `/api/health` to see
   `{"ok":true,"service":"lingoloom-gateway",…}`;
4. (optional) Worker → Settings → Variables → add encrypted secret
   `GATEWAY_TOKEN`.

## Test locally

```bash
node cloudflare-worker/test-worker.mjs
```

12 dependency-free checks cover CORS/preflight, health, optional token,
Ant-only allowlist, non-stream relay, split SSE normalisation, reasoning
filtering, JSON fallback, upstream 401 → 502, empty-content error, and key
redaction. The test mocks the upstream; it does not call Ant.

You can also test with Wrangler dev:

```bash
cd cloudflare-worker
npx wrangler dev
# then POST http://127.0.0.1:8787/api/ai/chat with your Ant key
```

## Limits

- Cloudflare Workers free plan: 100,000 requests/day; 10 ms CPU/request (this
  Worker is I/O-bound, so streaming/relay is fine); Workers has no request
  body/key storage by default.
- The Worker is an **AI chat relay only**. If you want TTS, dictionary and
  static hosting in one place, use the full Node gateway (`pnpm start` /
  Docker, see `../server/README.md` and `../docs/DEPLOYMENT.md`).
- A public gateway forwards users' Ant keys through your Worker. Keep
  `GATEWAY_TOKEN` set, do not log request bodies, and only share the URL with
  people you trust. Cloudflare may retain request metadata according to its
  own policies; this Worker does not add analytics or persistence.
- Ant's model names change; if a model is retired, edit the model field in
  LingoLoom to a current ID.

## Files

- `worker.mjs` — Worker implementation (ES module; no dependencies).
- `wrangler.toml` — Wrangler config; `workers_dev = true`.
- `test-worker.mjs` — dependency-free Node test suite.
