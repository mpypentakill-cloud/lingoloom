# Contributing to LingoLoom

Thanks for wanting to make language practice a little more human. 语织 is an
original, local-first project; small, thoughtful contributions are welcome.

## Good first contributions

- Add or improve a lesson (see [docs/CONTENT_SCHEMA.md](docs/CONTENT_SCHEMA.md))
  — original writing only; no lyrics, film scripts, news articles or copied
  dictionary entries.
- Add a language accent/voice pairing or review a translation.
- Add tests for a bug you found.
- Wire a real adapter for one of the reserved providers in
  [docs/PROVIDERS.md](docs/PROVIDERS.md) (Qwen3-TTS, Seed TTS, MiMo TTS,
  乡音阁, Tencent Hunyuan ASR, Oxford, Cantonese, FunTranslations, HablaFlow).
  Please include documentation/credentials flow and a mock-based test.
- Fix responsive / accessibility issues (we test 390 px–1440 px, light + dark).

## Development

Requirements: Node 20+ (tested on 24), pnpm 11. Optional: Python 3 with
`edge-tts` + `gTTS`, `espeak-ng`, Docker.

```bash
pnpm install --frozen-lockfile
pnpm dev:full          # gateway :8787 + Vite :5173
pnpm typecheck
pnpm test              # vitest unit suite
pnpm build
pnpm test:e2e          # Playwright; starts mock AI + gateway if none running
```

- `pnpm test:e2e` expects a production build in `dist/` (run `pnpm build`
  first). Chromium: `pnpm exec playwright install chromium`.
- Do not commit API keys, `.env`, or generated test artifacts.
- The gateway smoke suite lives in `server/smoke-test.mjs`:
  `PYTHON_BIN=<python-with-edge-tts> node server/smoke-test.mjs`.
- Content validation: `node scripts/validate_content.mjs`.
- Rebuild audio: `python scripts/generate_audio.py` (requires `edge-tts`; needs
  network). Rebuild packs: `node scripts/build_packs.mjs`.

## Pull requests

1. Keep the change focused; describe the user-visible problem and the fix.
2. Add or update tests when behaviour changes. Run typecheck, unit tests and the
   relevant E2E test.
3. Respect write scopes and existing design tokens (`src/styles/tokens.css`);
   use tokens rather than hard-coded light-mode colours so dark mode works.
4. UI copy should be bilingual (`useUiCopy()`), with zh default and natural
   English.
5. Do not weaken the gateway SSRF allowlist, logging hygiene, or the rule that
   keys are never persisted server-side/logged.
6. Never add a provider that is only a mock or an unverified guess and describe
   it as "integrated". Reserved providers should stay marked reserved.
7. By contributing code you agree it is licensed under MIT; content under
   CC BY 4.0 (see LICENSE and LICENSE-CONTENT).

## Reporting bugs / security

- Normal bugs: open an issue using the template; include browser, mode and
  console errors (never paste API keys).
- Security issues: do **not** open a public issue; see [SECURITY.md](SECURITY.md).

## Code of conduct

Be kind, be specific, assume good faith. See [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).
