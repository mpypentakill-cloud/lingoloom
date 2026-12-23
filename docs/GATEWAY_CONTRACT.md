# LingoLoom gateway contract (v1)

The gateway is optional: static deployments call AI providers directly from the browser.
When present (same origin or a custom `gatewayUrl`), the frontend routes AI chat, TTS and
dictionary lookups through it. **Keys travel in memory only; never log or persist them.**

## Runtime

- Node >= 20, ESM (`.mjs`), Express 5 and `fflate` already installed at repo root.
- Start: `node server/index.mjs`. Env: `PORT` (default 8787), `HOST` (default `0.0.0.0`),
  `GATEWAY_TOKEN` (optional), `ALLOW_CUSTOM_AI_HOSTS=1` (optional), `EXTRA_AI_HOSTS`
  (comma-separated), `PYTHON_BIN` (path to Python with edge-tts / gTTS), `DIST_DIR`
  (default `<repo>/dist`).
- Serve `dist/` statically; unknown non-`/api` GET requests return `dist/index.html`.
- CORS for `/api/*`: allow `*`; methods GET/POST/OPTIONS; headers include
  `Content-Type, Authorization, X-Gateway-Token, X-Requested-With`. Answer preflight 204.
- `express.json({ limit: '2mb' })`. Never echo API keys. Do not log request bodies.
- If `GATEWAY_TOKEN` is set, require header `x-gateway-token` on `/api/ai/*` and `/api/tts`.
  `/api/health` stays public. Return 401 JSON on mismatch.

## `GET /api/health`

```json
{
  "ok": true,
  "service": "lingoloom-gateway",
  "version": "0.1.0",
  "features": {
    "ai": true,
    "tts": ["edge", "gtts", "espeak"],
    "dictionary": ["dictionaryapi", "wiktionary"]
  }
}
```

## `POST /api/ai/chat`

Request:

```json
{
  "providerId": "deepseek",
  "apiKey": "sk-...",
  "model": "deepseek-chat",
  "baseUrl": "https://api.deepseek.com/v1",
  "system": "optional system prompt",
  "messages": [{"role": "user", "content": "..."}],
  "stream": true,
  "temperature": 0.8,
  "maxTokens": 700
}
```

- Provider defaults mirror `src/data/providers.ts` (deepseek, openai, anthropic, gemini,
  qwen, moonshot, zhipu, minimax, siliconflow, openrouter, groq, xai, ollama, lmstudio,
  custom). Treat all as OpenAI-compatible except `anthropic` (native `/v1/messages`).
- `system` is prepended as a `system` message for OpenAI-compatible providers. For Anthropic
  send it as the top-level `system` string.
- `baseUrl` override: allowed only when its hostname is a known provider host, or when
  `ALLOW_CUSTOM_AI_HOSTS=1`, or the host is listed in `EXTRA_AI_HOSTS`. Otherwise return
  400 `{ "error": { "message": "..." } }`. Local providers (`localhost`/`127.0.0.1`) follow
  the same rule; allow them by default **only if** you keep SSRF protection sound and
  document it. Recommendation: known hosts only unless env flag is set.
- Build chat URL: if base ends with `/chat/completions` use it; else if base contains a
  version segment (`/v1`, `/v4`, `/v1beta/openai`, ...) append `/chat/completions`; else
  append `/v1/chat/completions`. Anthropic: append `/v1/messages` (or `/messages` if base
  already ends `/v1`).
- Headers: OpenAI-compatible `Authorization: Bearer <key>`; add `X-Title: LingoLoom` for
  OpenRouter (optional). Anthropic: `x-api-key`, `anthropic-version: 2023-06-01`,
  `content-type: application/json`; body `{ model, max_tokens: maxTokens ?? 700, system,
  messages, stream, temperature }`.
- **Streaming (`stream: true`)** — always respond as normalized SSE:
  ```
  Content-Type: text/event-stream; charset=utf-8
  Cache-Control: no-cache, no-transform
  Connection: keep-alive
  X-Accel-Buffering: no

  data: {"delta":"Hello"}

  data: [DONE]
  ```
  Parse upstream OpenAI SSE (`choices[0].delta.content`, ignore reasoning fields) or
  Anthropic SSE (`content_block_delta` → `delta.text`). Handle chunks split across TCP
  packets. On upstream error before stream, return JSON error with 502/appropriate status.
  If error occurs mid-stream, send `data: {"error":"..."}` then `[DONE]`.
- **Non-streaming** — respond JSON `{ "text": "...", "model": "...", "usage": {...}? }`.
  Parse OpenAI `choices[0].message.content`; Anthropic join `content[].text`.
- Upstream errors: extract provider error message (e.g. `error.message`), return status 502
  with `{ "error": { "message": "Provider error: ...", "status": upstreamStatus } }`.
  Do not leak the key. Timeout ~120s.
- Abort upstream if the client disconnects.

## `POST /api/tts`

Request: `{ "provider": "edge" | "gtts" | "espeak", "text": "...", "voice": "en-GB-HollieNeural", "lang": "en", "rate": 1.0, "slow": false }`.

- Validate text (1–1800 chars), provider. Spawn `server/tts_worker.py` with args
  `<provider> <output-file>` and JSON on stdin; use `PYTHON_BIN` env or fall back to
  `python3`, `python`, `py`. Set a 60s timeout. Read the audio file and return with
  `Content-Type` (`audio/mpeg` for edge/gtts, `audio/wav` for espeak), `Cache-Control:
  public, max-age=86400` (or no-store if easier). Clean temp file in `finally`.
- Worker:
  - `edge`: `edge_tts.Communicate(text, voice, rate="+0%").save(path)`; map `rate` 1.0 →
    `+0%`, 0.8 → `-20%`, 1.2 → `+20%`; default voice `en-US-AvaMultilingualNeural`.
  - `gtts`: `gTTS(text=text, lang=lang or "en", slow=slow).save(path)`.
  - `espeak`: `espeak-ng -w path -v <voice or lang> -s <speed> text` (try `espeak-ng`, then
    `espeak`); mp3 not required, wav is fine. Return clear error if command missing.
  - Missing Python module/executable: exit non-zero with a concise stderr; Node maps to 503
    `{ "error": { "message": "..." } }` and includes which component is missing.
- Edge TTS needs network. gTTS needs network. eSpeak works offline if installed.

## `GET /api/dictionary?source=dictionaryapi|wiktionary&word=...&lang=en`

Normalized response:

```json
{
  "source": "dictionaryapi",
  "word": "serendipity",
  "phonetic": "/ˌserənˈdipədē/",
  "entries": [
    {
      "partOfSpeech": "noun",
      "definitions": [
        {"definition": "The occurrence of events by chance in a happy or beneficial way.", "example": "..."}
      ]
    }
  ]
}
```

- `dictionaryapi`: `https://api.dictionaryapi.dev/api/v2/entries/en/<encodeURIComponent(word)>`;
  map phonetic + meanings; 404 → 404 JSON.
- `wiktionary`: `https://en.wiktionary.org/api/rest_v1/page/definition/<encoded>`; it returns
  language-keyed entries; prefer `en` for English, otherwise first language. Map definitions.
  Set a `User-Agent: LingoLoom/0.1 (https://github.com/mpypentakill-cloud/lingoloom)`.
- Timeout ~12s, 502 on upstream failure. Reject missing/too-long word.
- Must work behind CORS from a static site.

## Static serving + misc

- `GET /api` → `{ service, endpoints: [...] }`.
- Health checks must not require `dist/` to exist.
- Add `app.use((err, req, res, next) => ...)` JSON error handler; don't expose stack traces.
- No caching of AI responses. No analytics. No database.

## Deployment files

- `Dockerfile`: multi-stage; Node 22 alpine + Python 3 + pip install `edge-tts gTTS` +
  `espeak-ng` (via apk) + build frontend (`corepack enable`, `pnpm install --frozen-lockfile`,
  `pnpm build`) then serve with `node server/index.mjs`. Use `dumb-init` or `tini` if easy.
  Expose 8787. Set `EDGE_TTS_PYTHON`/`PYTHON_BIN` appropriately.
- `docker-compose.yml`: build ., port 8787:8787, env `GATEWAY_TOKEN` optional,
  `ALLOW_CUSTOM_AI_HOSTS` optional, restart unless-stopped, healthcheck `/api/health`.
- `.dockerignore`: node_modules, dist, .git, test artifacts, docs assets, etc.
- `server/README.md`: short English/Chinese operator notes, env table, endpoint examples,
  security notes.

## Verification

Provide evidence in your final report: health JSON, a TTS sample (size + content-type), a
dictionary response for `serendipity`, and a mock OpenAI upstream test showing both normalized
SSE chunks and a non-streaming JSON response, plus a test of the Anthropic parsing path
(mock). Leave no test server running on port 8787.
