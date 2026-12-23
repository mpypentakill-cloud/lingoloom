# LingoLoom gateway (语织网关)

A small, stateless, self-hostable proxy for LingoLoom. It serves the built frontend from
`dist/` and exposes four API endpoints: AI chat (OpenAI-compatible + native Anthropic,
normalized streaming), TTS (Edge / gTTS / eSpeak), dictionary lookup and a health check.

The gateway is **optional** — the static app can call providers directly from the browser.
When a gateway is reachable (same origin or the `gatewayUrl` set in Settings), the frontend
routes AI chat, TTS and dictionary lookups through it, which avoids browser CORS limits.

```
server/
  index.mjs        Express 5 app: routes, SSRF guard, SSE relay, TTS worker bridge
  providers.mjs    Server-side mirror of src/data/providers.ts (ids, kinds, base URLs)
  tts_worker.py    Python worker: edge-tts / gTTS / espeak-ng
  smoke-test.mjs   Dependency-free smoke test (mock upstreams, ephemeral ports)
  README.md        This file
```

## Requirements

- Node.js **>= 20** and the repo dependencies (`pnpm install`; Express 5 is already in
  `package.json`).
- Python **3.9+** with `edge-tts` and `gTTS` for those two TTS providers
  (`python -m pip install edge-tts gTTS`).
- `espeak-ng` (or `espeak`) on `PATH` for the offline `espeak` provider — optional.

## Quick start

```bash
# from the repo root
pnpm install

# optional: TTS Python modules (use the interpreter you plan to pass as PYTHON_BIN)
python -m pip install edge-tts gTTS

# build the frontend so the gateway can serve it at http://localhost:8787
pnpm build

# start the gateway (PORT defaults to 8787)
PYTHON_BIN=/path/to/python node server/index.mjs
```

On Windows (PowerShell):

```powershell
$env:PYTHON_BIN = "C:\Path\To\python.exe"
node server/index.mjs
```

`pnpm gateway` / `pnpm start` run the same entry point. During development
`pnpm dev:full` runs the gateway on 8787 and Vite on 5173 (Vite proxies `/api`).

Health check without a frontend build: `GET /api/health` always works; the gateway logs a
hint and answers non-API requests with a helpful 404 when `dist/` is missing.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/api/health` | public | `{ ok, service, version, features }` |
| GET | `/api` | public | Service name + endpoint list |
| POST | `/api/ai/chat` | `GATEWAY_TOKEN` if set | OpenAI-compatible / Anthropic chat, SSE or JSON |
| POST | `/api/tts` | `GATEWAY_TOKEN` if set | Edge / gTTS / eSpeak audio bytes |
| GET | `/api/dictionary` | public | dictionaryapi.dev or Wiktionary, normalized |
| GET | anything else | — | `dist/` static file, or `dist/index.html` SPA fallback |

CORS for `/api/*`: `Access-Control-Allow-Origin: *`, methods `GET, POST, OPTIONS`, allowed
headers `Content-Type, Authorization, X-Gateway-Token, X-Requested-With`; preflight → `204`.

### Examples

```bash
# health
curl -s http://localhost:8787/api/health

# AI chat (non-streaming) — keys travel only in this request body
curl -s http://localhost:8787/api/ai/chat \
  -H 'Content-Type: application/json' \
  -d '{
    "providerId": "deepseek",
    "apiKey": "sk-...",
    "model": "deepseek-chat",
    "baseUrl": "https://api.deepseek.com/v1",
    "system": "You are a friendly English coach.",
    "messages": [{"role": "user", "content": "Say hello in one short sentence."}],
    "stream": false,
    "temperature": 0.8,
    "maxTokens": 200
  }'

# streaming: normalized SSE — data: {"delta":"Hello"} … data: [DONE]
curl -N http://localhost:8787/api/ai/chat \
  -H 'Content-Type: application/json' \
  -d '{"providerId":"openai","apiKey":"sk-...","model":"gpt-4.1-mini","messages":[{"role":"user","content":"Hi"}],"stream":true}'

# TTS -> MP3 bytes
curl -s -o speech.mp3 http://localhost:8787/api/tts \
  -H 'Content-Type: application/json' \
  -d '{"provider":"edge","text":"Hello from LingoLoom.","voice":"en-US-AvaMultilingualNeural","lang":"en","rate":1.0}'

# dictionary
curl -s 'http://localhost:8787/api/dictionary?source=dictionaryapi&word=serendipity&lang=en'
curl -s 'http://localhost:8787/api/dictionary?source=wiktionary&word=serendipity&lang=en'

# when GATEWAY_TOKEN is configured, add the header to /api/ai/* and /api/tts
curl -s http://localhost:8787/api/ai/chat -H 'x-gateway-token: YOUR_TOKEN' ...
```

Request / response details are specified in [`docs/GATEWAY_CONTRACT.md`](../docs/GATEWAY_CONTRACT.md).

## Environment variables

| Variable | Default | Description |
| --- | --- | --- |
| `PORT` | `8787` | Listen port. |
| `HOST` | `0.0.0.0` | Listen address. Use `127.0.0.1` to keep it local-only. |
| `GATEWAY_TOKEN` | unset | If non-empty, `/api/ai/*` and `/api/tts` require `X-Gateway-Token`. `/api/health` and `/api/dictionary` stay public. Empty = open. |
| `ALLOW_CUSTOM_AI_HOSTS` | unset | Set to `1` to allow any http(s) `baseUrl` host. **Disables the host allowlist** (see security notes); still rejects non-http(s) schemes and URLs with embedded credentials. |
| `EXTRA_AI_HOSTS` | empty | Comma-separated extra allowed AI hosts: `host`, `host:port` or a full origin. Example: `host.docker.internal, 127.0.0.1:18788`. |
| `PYTHON_BIN` | unset → `python3`, `python`, `py` | Python interpreter used for `server/tts_worker.py`. Set it when Python is not on `PATH` or when only a specific venv has edge-tts/gTTS. |
| `EDGE_TTS_PYTHON` | unset | Alias/fallback for `PYTHON_BIN` (checked after it). |
| `DIST_DIR` | `<repo>/dist` | Static frontend directory. Relative paths resolve against the process cwd. |
| `DICTIONARYAPI_BASE_URL` | `https://api.dictionaryapi.dev` | Optional mirror override (mostly for tests/self-hosted proxies). |
| `WIKTIONARY_BASE_URL` | `https://en.wiktionary.org` | Optional mirror override. |

## Behaviour notes

- **AI chat**: provider defaults mirror `src/data/providers.ts` (`deepseek`, `openai`,
  `anthropic`, `gemini`, `qwen`, `moonshot`, `zhipu`, `minimax`, `siliconflow`, `antdigital`, `openrouter`,
  `groq`, `xai`, `ollama`, `lmstudio`, `custom`). Only `anthropic` uses the native
  `/v1/messages` protocol; all others are OpenAI-compatible.
  - `system` is prepended as a `system` message for OpenAI-compatible providers and sent
    as the top-level `system` string for Anthropic (system-role messages in `messages` are
    lifted there too).
  - Streaming responses are always normalized SSE: `data: {"delta":"..."}` events ending
    with `data: [DONE]`. Upstream `reasoning*` / Anthropic `thinking_delta` content is
    ignored. A mid-stream failure emits `data: {"error":"..."}` then `[DONE]`.
  - Upstream non-2xx responses become HTTP 502 JSON:
    `{ "error": { "message": "Provider error: …", "status": <upstream status> } }`.
  - Timeouts: AI 120 s (whole stream), TTS 60 s, dictionary 12 s. Upstream requests are
    aborted when the client disconnects.
  - JSON body limit: 2 MB. `maxTokens` maps to `max_tokens`; Anthropic defaults to 700.
    For OpenAI o-series models (`o1`/`o3`/`o4`…) it maps to `max_completion_tokens` and
    `temperature` is omitted, mirroring the browser client.
- **TTS**: `provider` is `edge`, `gtts` or `espeak`; `text` 1–1800 chars.
  - `edge`: `edge_tts.Communicate(text, voice, rate="+0%")`; `rate` 1.0/0.8/1.2 →
    `+0%`/`-20%`/`+20%`; default voice `en-US-AvaMultilingualNeural`. Needs network.
  - `gtts`: `gTTS(text, lang, slow)`; default `lang=en`; needs network to Google Translate.
  - `espeak`: `espeak-ng` (or `espeak`) `-w out.wav -v <voice or lang> -s <speed>`;
    works offline. Edge-style neural voice ids sent by the UI fall back to `lang`.
  - Response: `audio/mpeg` (edge/gtts) or `audio/wav` (espeak), `Cache-Control: public,
    max-age=86400`. Temp files are created under the OS temp dir and removed afterwards.
  - Missing interpreter / module / espeak binary → HTTP 503 with a concise message naming
    the missing component. Timeout → 504.
- **Dictionary**: `source=dictionaryapi|wiktionary` (default `dictionaryapi`), `word`
  (required, ≤ 80 chars), `lang` (default `en`, e.g. `en`, `es`, `zh`). Output:
  `{ source, word, phonetic, entries: [{ partOfSpeech, definitions: [{ definition, example? }] }] }`.
  - dictionaryapi.dev: `GET /api/v2/entries/<lang>/<word>`; phonetic + meanings are merged
    by part of speech. Upstream 404 → 404 JSON.
  - Wiktionary: `GET /api/rest_v1/page/definition/<word>` with the project User-Agent;
    prefers the requested language key, then `en`, then the first language; HTML tags and
    entities are stripped from definitions/examples. `phonetic` is `""` (the endpoint has none).
  - Upstream failures/timeouts → 502 JSON.
- **Static**: `dist/` files are served as-is; unknown non-`/api` GET routes without a file
  extension return `dist/index.html`. Missing assets (e.g. `/assets/x.js`) return 404 rather
  than HTML. Without `dist/index.html`, non-API requests return a helpful 404 JSON.

## Security notes

- **Keys are memory-only.** API keys are read from the request body, forwarded to the
  provider, and never logged, persisted or echoed. Error messages are redacted for the key
  (plus common `sk-…` / `Bearer …` shapes) and truncated. Request bodies are never logged;
  the server only logs startup lines and `METHOD path → 5xx` (no query strings/headers).
- **Gateway token.** `GATEWAY_TOKEN` is compared in constant time and only guards
  `/api/ai/*` and `/api/tts`. It is sent by browsers as the `x-gateway-token` header. This is
  a shared secret, not a user account system; CORS `*` means any website can call an open
  gateway, so set a token before exposing it publicly.
- **SSRF / `baseUrl` allowlist.** `baseUrl` overrides are accepted only for:
  1. the built-in remote provider hostnames (e.g. `api.deepseek.com`, `api.openai.com`,
     `api.anthropic.com`, `openrouter.ai`, …; see `server/providers.mjs`),
  2. the built-in local provider origins exactly — `http://localhost:11434`,
     `http://127.0.0.1:11434`, `http://[::1]:11434` (Ollama) and the same hosts on `:1234`
     (LM Studio) — so the local-model providers work without an opt-in,
  3. hostnames / `host:port` entries in `EXTRA_AI_HOSTS`,
  4. anything (http/https only) when `ALLOW_CUSTOM_AI_HOSTS=1`.
  All other loopback ports, private/LAN/metadata addresses and unknown domains are rejected
  with HTTP 400 before any network call. Non-http(s) schemes, embedded URL credentials and
  fragments are always rejected. **Enabling `ALLOW_CUSTOM_AI_HOSTS=1` disables the host
  allowlist** — only do it on a gateway used by trusted people, or combine it with network
  egress restrictions. For Docker + host Ollama, add `host.docker.internal` to
  `EXTRA_AI_HOSTS` and use `http://host.docker.internal:11434/v1`.
- **No rate limiting / TLS termination** is built in. For a public deployment put the
  gateway behind a reverse proxy that terminates HTTPS, applies rate limits and sets a
  `GATEWAY_TOKEN`. Do not expose the port directly to the internet.
- **No analytics, no database, no response caching for AI** (`Cache-Control: no-store`).
  TTS responses are cacheable for one day; dictionary responses are not explicitly cached.
- The TTS worker receives only text/voice/lang/rate/slow (never AI keys). It runs as a
  child process with no shell; temp paths are generated server-side.

## Docker

```bash
# build + run with Compose (port 8787)
GATEWAY_TOKEN=change-me docker compose up -d --build
curl http://localhost:8787/api/health
docker compose logs -f lingoloom

# or plain Docker
docker build -t lingoloom:latest .
docker run --rm -p 8787:8787 -e GATEWAY_TOKEN=change-me lingoloom:latest
```

The multi-stage `Dockerfile`:

1. `node:22-alpine` build stage — `corepack enable`, `pnpm install --frozen-lockfile`,
   `pnpm build`, then `pnpm prune --prod` (pnpm 11 is pinned; `allowBuilds: { esbuild: true }`
   in `pnpm-workspace.yaml` approves esbuild's postinstall).
2. `node:22-alpine` runtime — adds `python3`, `py3-pip`, `espeak-ng`, `tini`,
   `ca-certificates`, installs `edge-tts` and `gTTS`, copies `dist/`, production
   `node_modules` and `server/`, sets `PYTHON_BIN=python3` / `EDGE_TTS_PYTHON=python3`,
   runs as `node` under `tini`, exposes 8787 and health-checks `/api/health`.

`docker-compose.yml` builds the image, publishes `8787:8787`, passes optional
`GATEWAY_TOKEN` / `ALLOW_CUSTOM_AI_HOSTS` / `EXTRA_AI_HOSTS` from the environment (or a local
`.env`), restarts `unless-stopped`, and health-checks `/api/health`.

Notes:
- Edge TTS and gTTS need outbound network from the container. The gateway's built-in
  `fetch` does **not** read `HTTP_PROXY`/`HTTPS_PROXY` by default; use a network that can
  reach the providers (or a transparent egress proxy). eSpeak works fully offline.
- If the frontend build fails, the image build fails at `pnpm build`; run `pnpm build`
  locally first to check.
- The image is not published; build it yourself. `.dockerignore` keeps `node_modules`,
  `dist`, `.git`, docs, tests, logs and env files out of the build context.

## Testing

```bash
# optional: path to a Python with edge-tts / gTTS installed
PYTHON_BIN=/path/to/python node server/smoke-test.mjs
```

`server/smoke-test.mjs` is dependency-free. It starts a mock AI/Wiktionary upstream and
four gateway instances on ephemeral ports (never 8787/8788), then checks: health + CORS,
preflight, static serving (present and missing `dist/`), token auth, allowlist/SSRF
behaviour, OpenAI + Anthropic streaming and non-streaming, chunk splitting across UTF-8
boundaries, reasoning-field filtering, mid-stream errors, client-disconnect abort, TTS
validation + live Edge TTS, missing-Python 503, live dictionaryapi.dev, mocked Wiktionary
normalization, and log hygiene. Live-network checks are reported as `SKIP` when the
upstream is unreachable. The suite is excluded from the Docker build context.

## Limitations

- Single stateless process; no queue, cache, database or per-user accounting.
- Node's global `fetch` ignores system proxy variables by default; networks that block
  Google/Bing/Wiktionary directly will see gTTS/Edge TTS/Wiktionary failures (the API
  returns clear 503/502 errors). dictionaryapi.dev worked in local testing; Wiktionary was
  verified through a mock because the test network could not reach it.
- Edge TTS is an unofficial Microsoft endpoint and may change or rate-limit; `edge-tts`
  upgrades can affect it. The worker uses a short connect timeout with one retry so a slow
  edge IP does not sink the request.
- gTTS has no built-in request timeout; a blocked Google endpoint can therefore use the
  full 60 s gateway timeout before returning 504. Prefer Edge TTS where it is reachable.
- TTS text is capped at 1800 chars per request; longer lines must be split by the client.
- Wiktionary definitions come from the English Wiktionary REST API; `phonetic` is empty and
  `lang` is matched against the response's language keys (fallback `en`, then first).
- `dictionaryapi` supports the languages its upstream supports; unsupported languages
  yield the upstream 404 mapped to a 404 JSON error.

---

## 中文说明（运维速览）

LingoLoom 网关是一个**无状态、可选**的自托管代理：既可托管 `dist/` 静态前端，也可让浏览器
通过同源接口调用 AI、TTS 与词典，绕过供应商的浏览器 CORS 限制。

- **启动**：`pnpm install && pnpm build`，然后 `PYTHON_BIN=<python> node server/index.mjs`
  （默认 `0.0.0.0:8787`）。TTS 需要 Python 3 + `edge-tts`、`gTTS`；`espeak-ng` 可选（离线）。
- **接口**：`GET /api/health`、`POST /api/ai/chat`、`POST /api/tts`、
  `GET /api/dictionary?source=dictionaryapi|wiktionary&word=...&lang=en`，以及静态资源与
  SPA 回退。`/api/*` 均返回 CORS 头，`OPTIONS` 预检返回 204。
- **流式**：无论上游是 OpenAI 兼容还是 Anthropic 原生协议，网关都统一输出
  `data: {"delta":"..."}`，并以 `data: [DONE]` 结束；流中途出错会先发
  `data: {"error":"..."}` 再发 `[DONE]`。
- **环境变量**：`PORT`、`HOST`、`GATEWAY_TOKEN`、`ALLOW_CUSTOM_AI_HOSTS`、`EXTRA_AI_HOSTS`、
  `PYTHON_BIN`/`EDGE_TTS_PYTHON`、`DIST_DIR`，以及可选的词典镜像
  `DICTIONARYAPI_BASE_URL`/`WIKTIONARY_BASE_URL`。详见上方英文表。
- **鉴权**：设置 `GATEWAY_TOKEN` 后，`/api/ai/*` 与 `/api/tts` 需要
  `X-Gateway-Token` 请求头；健康检查与词典保持公开。
- **安全**：API Key 只存在于内存，不写日志、不落盘、不回显；上游错误信息会脱敏。
  默认只允许内置供应商域名和本机 Ollama(`:11434`)/LM Studio(`:1234`)；其它
  `baseUrl`（包括其它 localhost 端口、局域网、元数据地址）一律 400 拒绝，除非把主机加入
  `EXTRA_AI_HOSTS`，或显式设置 `ALLOW_CUSTOM_AI_HOSTS=1`（会放开主机白名单，仅限可信
  部署）。公网部署请放在 HTTPS 反向代理之后并加限流。
- **Docker**：`docker compose up -d --build`（镜像内已含 Python、edge-tts、gTTS、
  espeak-ng、tini；多阶段构建先构建前端再拷贝 `dist/`）；健康检查 `/api/health`。
  Edge TTS / gTTS 需要容器可访问外网；Node 的 `fetch` 默认不读取系统代理环境变量。
- **测试**：`PYTHON_BIN=<python> node server/smoke-test.mjs`（使用随机端口与本地 mock
  上游；外网不可达时相关项自动 SKIP）。
