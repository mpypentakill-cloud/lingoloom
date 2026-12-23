# Deploying LingoLoom (global & mainland China)

LingoLoom is a static PWA plus an **optional** Node gateway. Pick the mode that
matches your audience. Nothing in the app calls a LingoLoom server or a Google /
analytics / font CDN.

| Mode | AI calls | Offline packs | Good for |
|---|---|---|---|
| Static (GitHub Pages, Cloudflare Pages, Netlify, Vercel, COS/OSS + CDN) | Browser → provider directly (CORS may matter) | PWA app shell + downloaded `.lingopack` audio in IndexedDB | Demo, personal use, users who use providers that allow browser calls or a custom gateway URL |
| Self-hosted Docker/Node gateway | Browser → same-origin gateway → provider | Same, plus gateway TTS (Edge/gTTS/eSpeak) and dictionary | Mainland China users, teams, public instances, users who want reliable TTS without CORS surprises |
| Local dev | Vite proxy → Node gateway | Same | Development |

## Option A — GitHub Pages (current demo)

The repo includes `.github/workflows/deploy-pages.yml`. On push to `main` it
installs with pnpm 11, typechecks, builds with `VITE_BASE=/lingoloom/`, and
publishes `dist/` to GitHub Pages.

The Pages build also sets `VITE_STATIC_MODE=true`: the app skips the same-origin
`/api/health` probe (there is no gateway on GitHub Pages, so this avoids a
console 404). A custom gateway URL configured in Settings still works normally.

1. Create a public repo named `lingoloom` (or adjust `VITE_BASE` in the workflow
   to `/<your-repo>/`).
2. Push this repository to `main`.
3. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
4. Wait for the workflow; the demo URL is typically
   `https://<user>.github.io/<repo>/`.

**Limitations of static mode**

- No `/api/health`, so the gateway is not auto-detected. Set a custom gateway URL
  in Settings if you have one; otherwise calls go browser → provider directly.
- Many providers allow CORS (DeepSeek, OpenRouter, etc.). Some do not; the app
  shows a CORS hint. Use Option B/C or a custom gateway in that case.
- Edge/gTTS/eSpeak TTS is unavailable without a gateway; the app falls back to
  browser Web Speech voices. The bundled lesson audio still works.
- GitHub Pages can be slow or intermittently unreachable from mainland China.
  For reliable access there, self-host the Docker image on a domestic VPS or
  deploy the static build to a domestic static host/CDN (Option D), with the
  gateway if you want AI.

### Other static hosts

Build with `VITE_BASE=/` (default) and publish `dist/`:

- **Cloudflare Pages / Netlify / Vercel**: build command `pnpm build`, output
  `dist`, Node 22 + pnpm 11. `pnpm-workspace.yaml` already allows the esbuild
  build script. Set `VITE_BASE` only when serving from a subpath.
- **Aliyun OSS / Tencent COS + CDN**: `pnpm build`, sync `dist/` to the bucket,
  configure SPA fallback to `index.html` only if using path routing (this app
  uses **hash routing**, so simple static hosting is enough; `404` fallback is
  optional). Add HTTPS + a CDN; no server needed.
- **Nginx / any static server**: serve `dist/`; hash routes need no rewrite.

Because the app uses `HashRouter`, deep links look like
`https://host/#/library/en-windowsill-tomato`; direct file hosting works.

## Option B — Docker (recommended for China / teams)

Requirements: Docker + Docker Compose (local Docker CLI was not available in the
build environment; the build stages were simulated and verified).

```bash
cp .env.example .env       # optional: set GATEWAY_TOKEN and ALLOW_CUSTOM_AI_HOSTS
docker compose up -d --build
# open http://localhost:8787
```

The multi-stage image:

- builds the frontend with Node 22 + pnpm 11,
- runs `pnpm prune --prod` and copies only runtime deps,
- installs Python 3 + `edge-tts` + `gTTS` + `espeak-ng` + `tini`,
- serves `dist/` and `/api/*` from one container on port 8787 as the `node` user.

For a public VPS: put Caddy/Nginx in front for TLS and rate limiting; do not
expose an unrestricted gateway. Recommendations:

- Set `GATEWAY_TOKEN` and configure the same token in Settings → AI models →
  Gateway. Note: the token is embedded in the browser/client and is not a user
  authentication system; it only deters casual misuse. Use real auth / IP
  allowlists / rate limits at the reverse proxy for public instances.
- Leave `ALLOW_CUSTOM_AI_HOSTS` unset unless you need arbitrary upstreams.
- Add `EXTRA_AI_HOSTS=host.docker.internal` to allow an Ollama/LM Studio running
  on the host. On Linux, use the Docker bridge host or deploy Ollama in the same
  compose network; local provider origins are restricted to exact localhost
  ports by default, so host access may need an explicit extra host and an
  adjusted base URL.
- The gateway does not store keys; it relays them in memory. Make sure the
  reverse proxy does not log request bodies.

### China network notes

- The image pulls packages from npm/PyPI/Alpine during build. If those are slow,
  build behind a proxy/registry mirror or build the image on a machine with
  access, then push it to a registry (ACR/TCR/Docker Hub mirror) and pull on the
  server. The running container needs outbound access to the chosen AI
  provider and (for Edge TTS) to Microsoft's speech endpoint.
- For AI, domestic providers (DeepSeek, Qwen, Kimi, Zhipu, MiniMax, SiliconFlow)
  are usually the fastest. Ollama gives fully local/offline inference.
- gTTS/Google and some Wiktionary endpoints may be unreachable; the app handles
  failures and falls back to browser TTS / local lexicon. Edge TTS is usually
  reachable but is an external service; eSpeak NG is fully offline if installed.
- The UI has no dependency on Google Fonts, jsDelivr, unpkg, analytics, or any
  external image. Fonts, icons, audio and illustrations are bundled.

## Option C — Node gateway (no Docker)

Requirements: Node 20+ (built/tested with Node 24), pnpm 11. Optional Python 3
with `edge-tts` and `gTTS` for server TTS, plus `espeak-ng` for offline TTS.

```bash
pnpm install --frozen-lockfile
pnpm build
pnpm start
# http://localhost:8787
```

Env: `PORT=8787 HOST=0.0.0.0` plus the variables in `.env.example`. For Python
TTS on Windows/macOS where `python3` is not on PATH, set `PYTHON_BIN` to the
interpreter that has `edge-tts` installed. Example:

```powershell
$env:PYTHON_BIN = "C:\Python312\python.exe"
pnpm start
```

### Development

```bash
pnpm install
pnpm dev:full   # gateway on :8787 + Vite on :5173 (Vite proxies /api → :8787)
```

If 8787 is already in use, run `PORT=8791 pnpm gateway` and point Vite's proxy
in `vite.config.ts` at the new port, or just use `pnpm build && pnpm start` for
a production-like check.

## Option D — domestic static hosting + optional gateway

For a fast mainland China demo without a server:

1. `VITE_BASE=/ pnpm build`
2. Upload `dist/` to Aliyun OSS / Tencent COS (or a domestic Pages offering),
   enable HTTPS + CDN.
3. Users bring their own domestic AI keys (DeepSeek/Qwen/Kimi etc.) and call
   providers directly from the browser. If a provider blocks CORS, deploy the
   Docker gateway separately and enter its URL + token in Settings.

All API paths are same-origin; there are no hardcoded LingoLoom endpoints.
Pack/audio URLs are derived from Vite's `BASE_URL`, so subpath hosting works
when you build with the matching `VITE_BASE`.

## Gateway environment

See [server/README.md](../server/README.md) and
[GATEWAY_CONTRACT.md](GATEWAY_CONTRACT.md). `.env.example` at the repo root lists
the main variables. Never commit `.env`.

## What is not in this repo

- No hosted AI credits, no default API keys, no LingoLoom account system.
- No server-side user database; learner data is in each browser's localStorage
  and IndexedDB. Use the built-in backup/restore (Settings → Data & privacy) for
  migrations.
- No Docker image is published to a registry; build locally or via your CI.
