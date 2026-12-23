# Providers, voice and dictionary sources

LingoLoom is **bring-your-own-key** and **local-first**. There is no LingoLoom
account and no LingoLoom-operated AI relay. This page is the honest map of what
is wired, what is optional, and what is deliberately reserved.

## 1. AI models (BYOK)

All providers are configured in **Settings → AI models**. Keys live only in this
browser's `localStorage`. When the optional gateway is available, requests are
relayed in memory through it (never logged/persisted); otherwise the browser
calls the provider directly. Direct browser calls may be blocked by CORS — use
the gateway or a provider that allows browser requests.

| Provider id | Base URL (default) | Suggested default model | Notes |
|---|---|---|---|
| `deepseek` | `https://api.deepseek.com/v1` | `deepseek-chat` | OpenAI-compatible; good value from mainland China. |
| `openai` | `https://api.openai.com/v1` | `gpt-4.1-mini` | o-series automatically uses `max_completion_tokens` and omits temperature. |
| `anthropic` | `https://api.anthropic.com` | `claude-sonnet-4-5` | Native Messages API (not OpenAI-compatible); supports direct browser access header. |
| `gemini` | `https://generativelanguage.googleapis.com/v1beta/openai` | `gemini-2.5-flash` | Google's OpenAI-compatibility endpoint. |
| `qwen` | `https://dashscope.aliyuncs.com/compatible-mode/v1` | `qwen-plus` | Alibaba Cloud Bailian / DashScope compatible mode. |
| `moonshot` | `https://api.moonshot.cn/v1` | `kimi-k2-turbo-preview` | Moonshot / Kimi. |
| `zhipu` | `https://open.bigmodel.cn/api/paas/v4` | `glm-4-flash` | Zhipu GLM. |
| `minimax` | `https://api.minimaxi.com/v1` | `MiniMax-Text-01` | MiniMax; base URL can differ by region/account — edit if needed. |
| `siliconflow` | `https://api.siliconflow.cn/v1` | `deepseek-ai/DeepSeek-V3` | One key for many open models. |
| `antdigital` | `https://maas-api.antdigital.com/v1` | `qwen3.6-plus` | 蚂蚁数科 DTMaaS；OpenAI 兼容，也可用 `lingdt-3.0-flash`。需在 [maas.antdigital.com](https://maas.antdigital.com/) 完成手机验证并创建 Key。**接口不返回 CORS 头，GitHub Pages 上必须走自建网关**；内置网关白名单已包含该主机。 |
| `openrouter` | `https://openrouter.ai/api/v1` | `openai/gpt-4.1-mini` | Aggregator; sends `X-Title: LingoLoom`. |
| `groq` | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | Fast inference. |
| `xai` | `https://api.x.ai/v1` | `grok-4-fast` | xAI Grok. |
| `ollama` | `http://localhost:11434/v1` | `qwen3:8b` | Local, no key. Works fully offline once the model is pulled. |
| `lmstudio` | `http://localhost:1234/v1` | `local-model` | Local LM Studio server. |
| `custom` | *(you enter it)* | *(you enter it)* | Any OpenAI-compatible endpoint. Enter the full prefix including `/v1` where required. |

> Model names change fast. The list in Settings is a set of suggestions; the
> model field is editable. If a model is retired, type the current model id from
> your provider's dashboard.

### Ant Digital DTMaaS notes

- Base URL: `https://maas-api.antdigital.com/v1`; protocol: OpenAI Chat
  Completions (the platform also offers an Anthropic-compatible endpoint, but
  LingoLoom's built-in preset uses OpenAI compatibility).
- Suggested models at the time of this release: `qwen3.6-plus`,
  `lingdt-3.0-flash`. Model names can change; check the MaaS console.
- The API requires a phone-verified account and a valid API Key created in the
  console. `401 Invalid API key: apikey not registered` means the key is not
  active/registered on this deployment; regenerate it in the console.
- **CORS**: the endpoint did not return `Access-Control-Allow-Origin` on
  preflight (`OPTIONS /v1/chat/completions` → 401), so a browser on GitHub Pages
  cannot call it directly. Use a self-hosted gateway (`pnpm start` / Docker) or
  a custom gateway URL in Settings. `maas-api.antdigital.com` is part of the
  gateway's built-in provider allowlist (`server/providers.mjs`), so no extra
  `EXTRA_AI_HOSTS` entry is needed for the built-in provider.

### How requests are made

- Chat is streamed via Server-Sent Events (SSE). The normalised stream is
  `data: {"delta":"..."}` … `data: [DONE]`.
- Coach analysis (corrections, chunks, completed task ids, praise) and the
  end-of-session note use a non-streaming JSON response from the same model.
- The coach prompt requests strict JSON; the client parses code fences and
  surrounding text defensively. If a coach call fails, the conversation still
  works and the recap falls back to local summaries.
- System prompts live in `src/lib/prompts.ts`. Roleplay prompt includes persona,
  accent, mood, CEFR level, i+1 instruction, the scene, the hidden mission and
  task ids. Coach output is stored in the error notebook and chunk notebook;
  it is never sent anywhere except back to your configured model.

### Direct vs gateway mode

- **Static demo (GitHub Pages, etc.)**: no `/api/health`; browser calls providers
  directly. Many providers allow this (DeepSeek/OpenRouter/etc.); some may
  block via CORS. If blocked, the app shows a friendly CORS explanation.
- **Self-hosted (`pnpm start` or Docker)**: same-origin `/api/health` is
  auto-detected; AI, TTS and dictionary calls go through the gateway. Optionally
  enter a custom gateway URL + token in Settings.
- Gateway allowlist: built-in provider hosts and local Ollama/LM Studio origins
  are allowed. Custom hosts are rejected unless `ALLOW_CUSTOM_AI_HOSTS=1` or
  listed in `EXTRA_AI_HOSTS` (e.g. `host.docker.internal`). This is SSRF
  protection for public deployments — do not widen it blindly.

### Adding a provider

1. Add an entry to `src/data/providers.ts` (UI catalog) using `kind: 'openai'`
   unless it speaks a different protocol.
2. Mirror it in `server/providers.mjs` if it should work through the gateway.
3. If it has a non-OpenAI protocol, add a branch to `runChat` in `src/lib/ai.ts`
   and the equivalent in `server/index.mjs`. See Anthropic for a complete example
   (native `/v1/messages`, top-level `system`, SSE `content_block_delta`).
4. Add a suggested model list and a docs/key URL.
5. Test with `pnpm test` and a mock upstream; never commit keys.

## 2. Voice & speech

| Provider | UI value | Transport | Network | Status |
|---|---|---|---|---|
| Browser Web Speech | `browser` | `window.speechSynthesis` (TTS), `SpeechRecognition` (dictation) | Voice/dictation support varies by browser/OS; system voices can work offline | **Built in** |
| Edge TTS | `edge` | Gateway → `server/tts_worker.py` → `edge-tts` | Yes | **Built in** (bundled lesson audio generated with it; live TTS via gateway) |
| gTTS | `gtts` | Gateway → Python `gTTS` | Yes (Google endpoint; often unavailable from mainland China) | **Adapter included** |
| eSpeak NG | `espeak` | Gateway → `espeak-ng`/`espeak` | No | **Adapter included** (requires the binary; not installed in this workspace) |
| Qwen3-TTS | — | — | — | **Reserved adapter** |
| Seed TTS 3.0 | — | — | — | **Reserved adapter** |
| 小米 MiMo-V2-TTS | — | — | — | **Reserved adapter** |
| 乡音阁 | — | — | — | **Reserved adapter** |
| 腾讯混元 Hy ASR 3.0 | — | — | — | **Reserved ASR adapter** (current dictation = browser SpeechRecognition) |

What "reserved" means: no public, stable request/response contract or credentials
were available for these services during this build, so guessing endpoints would
have produced fake integrations. The speech layer is a small, explicit adapter
surface (`src/lib/audio.ts` + `server/index.mjs` `/api/tts` +
`server/tts_worker.py`); adding a cloud provider requires a real endpoint,
credential flow, audio response handling and tests. See "Adding a TTS adapter"
below.

**Voices for the 120 bundled clips** were generated with `edge-tts` using the
voice pairings in `src/data/languages.ts` (`voiceA`/`voiceB` per accent). The
accent catalogue has 27 accents across 9 languages; TTS voice availability is
not the same as accent authenticity — the AI prompt carries the accent-specific
vocabulary/rhythm instructions. Some accents (e.g. Japanese Kansai, Korean
Busan, Italian Tuscan) are prompt-level accents that reuse the closest available
Edge voice; this is a known limitation.

**Adding a TTS adapter:** extend `src/data/../types.ts` `SpeechSettings.provider`,
add UI option in Settings, add a `/api/tts` provider branch + a worker function,
and map voice IDs per accent. For cloud providers, handle auth server-side in
the gateway (never embed cloud secrets in the client).

## 3. Dictionaries

| Source | Status | Endpoint / use |
|---|---|---|
| Local lexicon + lesson glossary | **Built in, offline** | `src/data/lexicon.json`, `glossary` fields; always checked first. Contextual meaning from the current line is shown before general senses. |
| dictionaryapi.dev / Free Dictionary API | **Built in** | `https://api.dictionaryapi.dev/api/v2/entries/en/{word}` via gateway or direct fallback. English only. |
| Wiktionary REST API | **Built in** | `/api/rest/v1/page/definition/{word}` via gateway or direct fallback; English Wiktionary is the default. Network reachability varies (blocked on some networks); local fallback remains. |
| Oxford Dictionaries API | **Reserved** | Needs app ID + app key and a plan; not wired in this release. |
| `dic.cantonese.top/api` | **Reserved** | The host returned HTTP 403 during the build; no endpoint guessed. |
| `kfcd/yyzd` (開放粵語字典) | **Reference / planned data** | CC BY 3.0 (as credited by the project). Not bundled. Could power a future Cantonese lexicon; cite the project and license before importing data. |
| `api.wpcy.com` | **Reference** | An API catalogue, not a dictionary endpoint. Useful for discovering specs; not called at runtime. |
| FunTranslations API | **Reserved / not wired** | Fun style transfers (pirate, Yoda, etc.), not general translation. |
| HablaFlow | **Reserved / not wired** | No public API documentation was verified; not guessed. |

Settings → Voice & dictionary lets you toggle `dictionaryapi` and `wiktionary`.
The local lexicon and glossaries are always on. If both online sources are
unreachable, word lookup still shows the local/contextual result and the AI
"explain in context" option (when a model is configured).

The "contextual meaning first" behaviour: clicking a word first checks the
current segment's `glossary`; if absent, it checks the local lexicon; online
dictionary results appear below in a capped list, never replacing the in-line
context. An "explain in context" call asks the model for 2–3 sentences about
this word in this line, not a dictionary dump.

## 4. Translation sources

- **AI translation** (configured model) is the general-purpose path. It returns
  a main natural translation, two labelled alternatives, nuance notes, and
  reusable chunks, using a strict JSON schema.
- **Offline phrasebook** (31 original phrases, bilingual zh/en) powers no-key
  demos and offline use. It detects phrasebook matches and shows an explicit
  "offline phrasebook hit" badge, plus context note; otherwise it falls back to
  local lexicon senses or explains how to connect a model.
- **FunTranslations / HablaFlow** are not wired; see the matrix above. No
  third-party translation API is called silently.

## 5. Environment variables (gateway)

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `8787` | Gateway listen port |
| `HOST` | `0.0.0.0` | Listen host |
| `GATEWAY_TOKEN` | empty | If set, required as `x-gateway-token` for `/api/ai/*` and `/api/tts`; health/dictionary remain public |
| `ALLOW_CUSTOM_AI_HOSTS` | empty | `1` allows arbitrary http(s) AI base URLs (dangerous on public deployments) |
| `EXTRA_AI_HOSTS` | empty | Comma-separated allowed hosts/origins (e.g. `host.docker.internal`) |
| `PYTHON_BIN` / `EDGE_TTS_PYTHON` | auto-detect | Python with edge-tts / gTTS installed |
| `DIST_DIR` | `<repo>/dist` | Static build directory |
| `DICTIONARYAPI_BASE_URL`, `WIKTIONARY_BASE_URL` | public endpoints | Overrides for testing/mirrors |

See [server/README.md](../server/README.md) and [GATEWAY_CONTRACT.md](GATEWAY_CONTRACT.md).

## 6. Source notes

- The source list in the original product brief (Wiktionary, dictionaryapi.dev /
  Free Dictionary API, `dic.cantonese.top`, `kfcd/yyzd` CC BY 3.0, `api.wpcy.com`,
  Oxford Dictionaries API, FunTranslations API, HablaFlow; Qwen3-TTS, Seed TTS
  3.0, MiMo-V2-TTS, 乡音阁, Tencent Hunyuan Hy ASR 3.0, edge-tts, eSpeak NG,
  gTTS) was evaluated. The implemented set is exactly what is marked **Built in**
  / **Adapter included** above. The remaining items are listed with their
  blockers rather than claimed as live. Contributions that add real adapters
  with tests are very welcome.
- Attribution details and licenses: [ATTRIBUTIONS.md](ATTRIBUTIONS.md).
