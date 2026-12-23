# Attributions & third-party services

LingoLoom's original code is MIT-licensed and its original content is CC BY 4.0.
This page records the open-source dependencies and the external APIs the app can
call. Nothing here is bundled except the npm dependencies and the original
content in `src/data/` and `public/audio/`.

## Open source

| Project | Use | License |
|---|---|---|
| [React](https://react.dev/) / [React Router](https://reactrouter.com/) | UI and hash routing | MIT |
| [Vite](https://vite.dev/) | build tooling | MIT |
| [Zustand](https://github.com/pmndrs/zustand) | local state + persistence | MIT |
| [idb](https://github.com/jakearchibald/idb) | IndexedDB wrapper for offline audio/packs | ISC |
| [fflate](https://github.com/101arrowz/fflate) | `.lingopack` ZIP read/write | MIT |
| [lucide](https://lucide.dev/) | icons | ISC |
| [Fraunces](https://github.com/undercasetype/Fraunces) / [Manrope](https://github.com/sharanda/manrope) via Fontsource | bundled display/body fonts | SIL Open Font License 1.1 |
| [Express](https://expressjs.com/) | optional self-hosted gateway | MIT |
| [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) / Workbox | installable PWA + offline app shell | MIT |
| [edge-tts](https://github.com/rany2/edge-tts) | optional server-side Edge TTS bridge | LGPL-3.0 (see upstream) |
| [gTTS](https://github.com/pndurette/gTTS) | optional server-side Google Translate TTS bridge | MIT |
| [eSpeak NG](https://github.com/espeak-ng/espeak-ng) | optional offline TTS executable | GPL-3.0 (separate executable) |
| [Playwright](https://playwright.dev/) | E2E tests | Apache-2.0 |
| [Vitest](https://vitest.dev/) | unit tests | MIT |

Font files are self-hosted by Vite; the app never calls a font CDN.

## AI model providers (BYOK)

No provider is bundled with a key. LingoLoom ships adapters for:

- **OpenAI-compatible Chat Completions:** DeepSeek, OpenAI, Google Gemini
  (OpenAI compatibility endpoint), Qwen / DashScope, Moonshot Kimi, Zhipu GLM,
  MiniMax, SiliconFlow, 蚂蚁数科 DTMaaS (Ant Digital), OpenRouter, Groq, xAI Grok, Ollama, LM Studio, and any
  custom OpenAI-compatible endpoint.
- **Native Anthropic Messages API:** Claude models, including the
  `anthropic-dangerous-direct-browser-access` header for direct browser calls.

Your use of each provider is governed by that provider's own terms and privacy
policy. LingoLoom never proxies requests through a LingoLoom-operated server.
See [PROVIDERS.md](PROVIDERS.md) for the full matrix and how to add an adapter.

## Voice & speech

| Service | Status in LingoLoom | Notes |
|---|---|---|
| Browser Web Speech (`speechSynthesis`, SpeechRecognition) | **Built in** | Offline TTS when system voices are installed; dictation availability depends on browser/OS/network. |
| Edge TTS (via `edge-tts`) | **Built in through optional gateway** | Used to generate the 120 bundled lesson clips and for live TTS. Needs network + Python + `edge-tts`. |
| gTTS | **Adapter included** | Through the gateway/Python worker; network required. |
| eSpeak NG | **Adapter included** | Offline if `espeak-ng` is installed; used through the gateway. |
| Qwen3-TTS | Reserved adapter | Not wired in this release; requires vendor credentials/endpoint. |
| Seed TTS 3.0 | Reserved adapter | Not wired; requires vendor credentials/endpoint. |
| Xiaomi MiMo-V2-TTS | Reserved adapter | Not wired; requires vendor credentials/endpoint. |
| 乡音阁 (Xiangyin Ge) | Reserved adapter | Not wired; requires vendor credentials/endpoint. |
| 腾讯混元 Hy ASR 3.0 (Tencent Hunyuan) | Reserved ASR adapter | Not wired; current dictation uses browser SpeechRecognition. |

We deliberately mark unimplemented cloud voices as reserved rather than showing
fake "connected" states. The adapter points are documented in
[PROVIDERS.md](PROVIDERS.md).

## Dictionaries & translation

| Source | Status in LingoLoom | Attribution / terms |
|---|---|---|
| Local lexicon + lesson glossaries | **Built in, offline** | Original, CC BY 4.0 (LingoLoom) |
| [dictionaryapi.dev](https://dictionaryapi.dev/) / Free Dictionary API | **Built in** | Free API; definitions remain the property of their upstream sources; see the API site. |
| [Wiktionary](https://www.wiktionary.org/) REST API | **Built in** (gateway + direct fallback) | Text available under CC BY-SA 4.0; definitions are fetched live and not bundled. |
| Oxford Dictionaries API | Reserved | Requires an app ID/key and a paid plan; not wired in this release. |
| [dic.cantonese.top](https://dic.cantonese.top/) | Reserved | Endpoint returned 403 during the build; not wired. |
| [kfcd/yyzd](https://github.com/kfcd/yyzd) — 開放粵語字典 | Reference / planned Cantonese data | CC BY 3.0 as credited by the project; no data copied into this repo yet. |
| [api.wpcy.com](https://api.wpcy.com/) | Reference | A public API catalogue (not a dictionary endpoint); used as an API landscape reference. |
| [FunTranslations API](https://funtranslations.com/api) | Reserved / not wired | Fun style-transfer endpoints (not a general translator). |
| HablaFlow | Reserved / not wired | Public API documentation was not available during the build; no endpoint guessed. |
| AI translation | **Built in (BYOK)** | Uses the user's configured model; output quality/terms follow the model provider. |

The offline phrasebook (31 entries) and local lexicon (55 entries) are original
LingoLoom content. For single words, local senses and the lesson-specific
glossary are always shown before any online definitions, so the learner sees
"what it means in this line" rather than a wall of dictionary senses.

## Content

All 18 lessons, 10 roleplay scenarios, 55 lexicon entries, 31 phrases and all
12 cover illustrations are original works created for LingoLoom. The "short
video" and "film scene" lessons use original animated editorial illustrations
plus narration — no stock footage, film clips, lyrics, or news articles were
used. The "PingoAI" name in the original brief is treated as product inspiration
only; no PingoAI code, copy, or assets are included.

If you believe an attribution is missing or incorrect, please open an issue.
