# syntax=docker/dockerfile:1

# ---------------------------------------------------------------------------
# Stage 1 — build the static frontend (Vite) and drop dev dependencies.
# ---------------------------------------------------------------------------
FROM node:22-alpine AS build
WORKDIR /app

ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 \
    CI=true

# pnpm 11 produced pnpm-lock.yaml (lockfileVersion 9.0); pin the same version.
RUN corepack enable \
 && corepack prepare pnpm@11.28.5 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./

# pnpm 11 requires build scripts to be approved in pnpm-workspace.yaml
# (`allowBuilds: { esbuild: true }`), which lets esbuild's postinstall run.
RUN pnpm install --frozen-lockfile

COPY . .
RUN pnpm build

# Keep only production dependencies for the runtime image (express + its deps).
RUN pnpm prune --prod

# ---------------------------------------------------------------------------
# Stage 2 — runtime: Node 22 + Python 3 TTS workers + espeak-ng + tini.
# ---------------------------------------------------------------------------
FROM node:22-alpine AS runtime

# edge-tts and gTTS need Python 3 + pip; espeak-ng provides offline TTS.
RUN apk add --no-cache \
      python3 \
      py3-pip \
      espeak-ng \
      tini \
      ca-certificates \
 && python3 -m pip install --no-cache-dir --break-system-packages edge-tts gTTS

WORKDIR /app

ENV NODE_ENV=production \
    PORT=8787 \
    HOST=0.0.0.0 \
    PYTHON_BIN=python3 \
    EDGE_TTS_PYTHON=python3

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY server ./server

# The server only writes to os.tmpdir(); /app can stay read-only for `node`.
USER node

EXPOSE 8787

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 8787) + '/api/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# tini reaps zombies and forwards SIGTERM so `docker stop` shuts down cleanly.
ENTRYPOINT ["tini", "--"]
CMD ["node", "server/index.mjs"]
