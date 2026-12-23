# Security & privacy

LingoLoom is local-first and bring-your-own-key. This note explains the trust
boundaries and how to report a problem.

## What is stored where

- **Browser `localStorage` (`lingoloom-state-v1`)**: profile, learning
  progress, chunks, errors, sessions, installed pack metadata, gateway URL/token
  and provider API keys. Keys are only as safe as the device/browser; a shared
  device or malicious extension can read them.
- **IndexedDB (`lingoloom-offline`)**: imported offline pack audio blobs and
  manifests.
- **Service worker cache**: app shell assets and runtime audio/pack cache.
- **Gateway**: no database, no key storage, no analytics, no request-body
  logging. API keys are relayed in memory to the chosen provider.
- **No LingoLoom server or account** exists. There is no cloud sync. Backups are
  manual JSON downloads and intentionally omit API keys and gateway tokens.

## Network calls

- AI chat/translation/coach calls go to the active provider's API (or to the
  configured gateway, which relays them).
- Voice audio (live TTS) goes to the configured TTS provider; Edge TTS and gTTS
  require network. Browser speech may use the OS's voices.
- Dictionary lookups go to dictionaryapi.dev and/or Wiktionary (directly or
  through the gateway) only for the clicked word.
- No Google Fonts, analytics, CDNs or tracking pixels are loaded by the app.
  All fonts, icons, illustrations and lesson audio are bundled.

## Gateway hardening

- Host allowlist / SSRF guard: built-in provider hosts plus exact local
  Ollama/LM Studio origins are allowed; other custom hosts require
  `ALLOW_CUSTOM_AI_HOSTS=1` or `EXTRA_AI_HOSTS`. Non-HTTP(S), embedded
  credentials and fragments are rejected.
- Optional `GATEWAY_TOKEN` is checked on `/api/ai/*` and `/api/tts` with a
  constant-time comparison. It is a shared secret embedded client-side if used
  in a browser app — **not** user authentication. For a public instance, add
  real authentication/rate limiting/TLS at a reverse proxy.
- Request body limit 2 MB; TTS text limit 1,800 chars; dictionary word length
  limit; upstream timeouts. No stack traces or keys in error responses/logs.
- `/api/ai/chat` is a relay: anyone who can reach an unrestricted public gateway
  could use their own keys through it. Restrict network access or set
  `GATEWAY_TOKEN`; do not run an open instance on the public internet.
- Docker runs the service as the unprivileged `node` user.

## Known limitations

- LocalStorage is not encrypted. Use full-disk encryption / a dedicated browser
  profile on shared machines; clear your key in Settings after use.
- Importing a `.lingopack` lets a pack replace audio/manifest under its own ID
  and add content. Packs cannot execute code; text is rendered as escaped React
  text. Treat third-party packs like any downloaded file.
- No rate limiting or TLS built into the Node gateway; deploy behind a proxy.
- Model output is untrusted content. It is rendered as plain text (no HTML
  injection). Coach JSON is parsed and validated; unknown task ids/categories
  are filtered.
- Browser extensions, compromised dependencies and malicious AI providers are
  outside the app's control.

## Reporting a vulnerability

Please email the maintainers via the GitHub profile linked from the repository
(or use GitHub's private vulnerability reporting if enabled) rather than opening
a public issue. Include reproduction steps, impact and the affected version.
We aim to acknowledge within 72 hours and will credit reporters if desired.
