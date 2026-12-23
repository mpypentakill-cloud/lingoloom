# Browser-friendly self-hosted gateway options

LingoLoom's frontend is static and calls either a provider directly or a
gateway you control. A gateway is needed when a provider (for example
`maas-api.antdigital.com`) does not send CORS headers, or when you want one place
for AI + TTS + dictionary traffic.

> **A gateway only fixes CORS and routing.** It cannot make an invalid API key
> valid. If Ant returns `401 Invalid API key: apikey not registered`, first
> complete phone verification and create an active key at
> <https://maas.antdigital.com/>.

## Compare the options

| Option | Cost | Setup | Best for | What it supports |
|---|---|---|---|---|
| **Cloudflare Worker** — [`cloudflare-worker/`](../cloudflare-worker/README.md) | Free tier (Workers 100k req/day) | `npx wrangler deploy` (~2 min) | Ant Digital on GitHub Pages | AI chat only (Ant), CORS, SSE, optional token; no TTS/dictionary |
| **LingoLoom Node gateway + Docker on a VPS** — [`server/README.md`](../server/README.md), [`Dockerfile`](../Dockerfile) | VPS / container host | `docker compose up -d --build` | Full self-hosting, teams, mainland China | AI (all 16 providers), Edge/gTTS/eSpeak TTS, dictionaries, static app, CORS, optional token |
| **Local gateway + public tunnel** — `pnpm start` + Cloudflare Quick Tunnel / Tailscale Funnel / ngrok | Free for a quick test | 2 terminals | Testing your own key from the live Pages app | Same as Node gateway; URL is temporary / tied to your machine |
| **Vercel / Netlify / Deno Deploy function** | Free tiers vary | Adapt the Worker / gateway contract | Teams already on those platforms | Custom; not shipped as a preset in this release |

## Option 1 — Cloudflare Worker (quickest for Ant Digital on GitHub Pages)

The repo ships a dependency-free Worker that implements LingoLoom's
`GET /api/health` and `POST /api/ai/chat` contract for Ant Digital:

```bash
cd cloudflare-worker
npx wrangler login
npx wrangler deploy
# optional: npx wrangler secret put GATEWAY_TOKEN
```

Copy the `https://lingoloom-ant-gateway.<subdomain>.workers.dev` URL, then in
LingoLoom:

1. **Settings → AI models → 蚂蚁数科 DTMaaS**;
2. API Key: a valid Ant key; Model: `qwen3.6-plus`;
3. **Gateway URL**: the Worker URL; **Gateway token**: your secret if set;
4. **Check gateway** → **Test connection**.

Details, limits and security notes: [`cloudflare-worker/README.md`](../cloudflare-worker/README.md).
The Worker is Ant-only, so it is not an open proxy; it returns CORS `*`; it
normalises SSE and never logs keys.

## Option 2 — Full Node gateway on a public server (recommended for all features)

```bash
# on a VPS with a public HTTPS domain, or behind Caddy/Nginx
git clone https://github.com/mpypentakill-cloud/lingoloom.git
cd lingoloom
cp .env.example .env        # optional GATEWAY_TOKEN; never commit .env
docker compose up -d --build
```

Then either:

- **Use the same origin** (visit `https://your-gateway.example.com/`): LingoLoom
  auto-detects `/api/health`; nothing to enter in Settings.
- **Keep GitHub Pages as the UI** and set **Gateway URL** in Settings to
  `https://your-gateway.example.com` (plus token if configured).

The Node gateway already returns `Access-Control-Allow-Origin: *`, answers
`OPTIONS`, proxies AI (OpenAI-compatible + Anthropic), Edge TTS/gTTS/eSpeak,
dictionaryapi.dev/Wiktionary, and serves the built frontend. For Ant, the
built-in provider list includes `maas-api.antdigital.com` (no extra
`EXTRA_AI_HOSTS` needed). See [DEPLOYMENT.md](DEPLOYMENT.md) for TLS, tokens,
rate limiting and mainland-China notes.

## Option 3 — Local gateway + a tunnel (fastest way to test your key)

Run the existing gateway locally:

```bash
pnpm build
pnpm start                 # http://127.0.0.1:8787
```

In a second terminal, expose it over HTTPS:

- **Cloudflare Quick Tunnel** (free, no account):
  ```bash
  cloudflared tunnel --url http://localhost:8787
  ```
  copy the printed `https://<random>.trycloudflare.com` URL.
- **Tailscale Funnel** (Tailscale account; stable tailnet name):
  ```bash
  tailscale funnel 8787
  ```
- **ngrok** (ngrok account/authtoken):
  ```bash
  ngrok http 8787
  ```
- `npx localtunnel --port 8787` also works but is less reliable.

Then in the live GitHub Pages app set **Settings → AI models → Gateway URL** to
the tunnel URL (and token if `GATEWAY_TOKEN` is set), choose **蚂蚁数科 DTMaaS**
and test.

Quick Tunnel URLs change when the process restarts and the tunnel is only alive
while your machine is on. Use Docker + a domain for a permanent gateway.

## What a LingoLoom-compatible gateway must do

If you adapt another platform (Vercel/Netlify/Deno/Cloudflare Worker), implement:

1. **`GET /api/health`** → JSON with `ok: true` and a `service` string containing
   `lingoloom` (the frontend checks this to auto-detect the gateway).
2. **`POST /api/ai/chat`** with `{providerId, apiKey?, model, baseUrl?, system?,
   messages, stream, maxTokens?, temperature?}`.
3. **CORS**: allow `https://mpypentakill-cloud.github.io` (or `*`); methods
   `GET, POST, OPTIONS`; headers `Content-Type, Authorization, X-Gateway-Token,
   X-Requested-With`; answer preflight with 204.
4. **Streaming**: normalized SSE `data: {"delta":"..."}` ending in `data: [DONE]`
   (not raw OpenAI events — LingoLoom's gateway mode expects normalized SSE).
   Handle events split across chunks; ignore reasoning fields; send
   `data: {"error":"..."}` + `[DONE]` on mid-stream errors.
5. **Non-streaming**: JSON `{text, model?, usage?}`; upstream errors should
   return a JSON error with status 502 and a `Provider error: …` message.
6. Optional but recommended: `x-gateway-token` shared secret; allowlist only the
   provider hosts you intend to relay; no request-body/key logging.

The Cloudflare Worker and the Node gateway are both working reference
implementations of this contract.

## Security notes

- A public gateway sees the API keys users send through it. Only share yours
  with people you trust; set `GATEWAY_TOKEN`; prefer a VPS/reverse proxy with
  TLS and rate limiting.
- Never commit API keys, `.env`, or gateway tokens. The static frontend does
  not contain any keys.
- Ant's `apikey not registered` is a platform/key issue, not something a proxy
  can fix. Rotate keys that have been pasted into chat or public channels.
- Cloudflare Quick Tunnel and ngrok are development tools; they are not a
  permanent hosting solution.
