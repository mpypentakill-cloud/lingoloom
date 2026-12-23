# Changelog

## Unreleased

- Added **Ant Digital DTMaaS (蚂蚁数科)** as a built-in OpenAI-compatible provider
  (`antdigital`, `https://maas-api.antdigital.com/v1`, suggested models
  `qwen3.6-plus` / `lingdt-3.0-flash`), mirrored in the gateway provider list.
  The endpoint does not send CORS headers; use the self-hosted gateway on
  GitHub Pages.
- Added a **Cloudflare Worker** gateway (`cloudflare-worker/`) that relays
  Ant Digital AI chat with CORS + normalized SSE, plus a comparison of
  self-hosted gateway options in [docs/SELF_HOSTED_GATEWAY.md](docs/SELF_HOSTED_GATEWAY.md).
- Raised the coach token cap for reasoning-capable free/open models (so they
  can finish JSON after internal reasoning).

## 0.1.0 — 2026-12-23

First public release of **LingoLoom 语织**.

### Added

- **AI roleplay studio**: 10 original scenarios (6 English, 2 Spanish, 2 Chinese)
  with 10 accents and 10 moods, 15 BYOK model providers, streaming chat,
  per-turn coach analysis (corrections, chunks, task progress, praise), voice
  input via Web Speech, TTS playback, translation-on-demand, auto-translate
  option, end-of-session recap with AI/local notes and score.
- **Offline demo mode**: every scenario has a 5-turn scripted demo with
  corrections and task completion, so the full flow works without any API key.
- **i+1 graded library**: 18 original lessons across short video, podcast,
  story, daily dialogue, news and film scene; 120 narrated segments in 9 accents
  (generated with edge-tts); 12 original animated illustrations; filters by type,
  level, topic and search; progress and completion.
- **Interactive player**: animated storyboard, per-segment audio (offline blob
  or streamed), subtitle modes off/target/bilingual, clickable words with
  context-first meaning, local dictionary + dictionaryapi.dev/Wiktionary,
  "explain in context" with the configured model, key phrases and notes.
- **Chunk SRS**: due queue, reveal, four-grade scheduling, keyboard shortcuts,
  completion summary, next-due preview.
- **Error notebook**: automatic collection from roleplay, dedupe, categories,
  search, mastery, manual add, delete, JSON export.
- **Translation desk**: AI translation with two alternatives, nuance notes and
  chunks; offline phrasebook (31 entries) and local lexicon fallback; history,
  copy, TTS, save-to-chunks.
- **Offline packs**: three starter `.lingopack` downloads (12 EN / 3 ES / 3 ZH
  lessons, 120 audio clips), install progress, installed manager, export,
  custom import, current-language export; IndexedDB audio; PWA service worker;
  explicit offline mode in Library.
- **Settings**: provider gallery and per-provider key/model/base URL, connection
  test, gateway detection/config, coach behaviour, speech provider/speed/test,
  dictionary toggles, learning preferences, theme, backup/restore, resets.
- **Bilingual UI** (Chinese default, English switch) with no external CDNs;
  light and dark themes; mobile layouts down to 320–390 px.
- **Optional self-hosted gateway**: OpenAI-compatible + native Anthropic chat
  relay with normalized SSE, Edge TTS/gTTS/eSpeak worker, dictionary proxy,
  static serving, CORS, optional token, SSRF allowlist, Dockerfile + compose.
- **Docs and QA**: content validator, 20 unit tests, 7 Playwright E2E tests,
  37 gateway smoke checks, screenshots, deployment/provider/pack docs.

### Known limitations

- Cloud voice/ASR and dictionary sources beyond Browser/Edge/gTTS/eSpeak and
  dictionaryapi.dev/Wiktionary are reserved adapters (see docs/PROVIDERS.md),
  not live integrations.
- "Short video" and "film scene" content are original animated illustrations
  with narration, not licensed stock/film footage.
- Static deployment may hit provider CORS restrictions; use the gateway.
- No account sync; backups are manual. No server-side key storage.
- Gateway has no built-in TLS/rate limiting/auth beyond optional shared token.
- Live Wiktionary/gTTS/Edge TTS availability depends on network reachability.
