# syntax=docker/dockerfile:1

# The auditor as one deployable process: the built UI served by the API that
# powers it, so the browser talks to one origin and no CORS allowlist is needed
# in the normal deployment.
#
# The runtime image carries Chromium, because the browser transport is what
# clears a managed challenge and renders the post-script DOM. Without it the
# audit still runs, but fetch-only, and every dossier says so in its own
# coverage statement — a limitation an operator should not discover after
# paying for the image.

FROM node:22-bookworm-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

COPY tsconfig.json tsconfig.server.json vite.config.ts index.html ./
COPY demo ./demo
# A third Vite input. Without this line the image build fails at `vite build`
# with "Could not resolve MPR/index.html" — the console is the one page that
# exists only to be deployed, so a container that cannot build it is a
# container that cannot be published at all.
COPY MPR ./MPR
# A fourth Vite input, and the same lesson as the third: a page that exists only
# to be deployed still has to be in the build context, or `vite build` fails on
# an entry it cannot resolve. The legal page is static, so nothing else about it
# is needed here.
COPY legal ./legal
COPY verify ./verify
# The offline verifier's shell. It is a Vite entry (`vite.config.ts` names
# `offline/index.html`), so an image that does not carry the directory fails at
# `npm run build` with UNRESOLVED_ENTRY — a deploy that never reaches the host,
# reported as a build failure rather than as a missing page.
COPY offline ./offline
# The documents an auditor reads before asking a question. Each is a Vite
# input, so an image that does not carry it fails the build on a missing
# entry rather than shipping a site without its notices.
COPY privacy ./privacy
COPY cookies ./cookies
COPY accessibility ./accessibility
COPY compliance ./compliance
COPY public ./public
COPY src ./src
COPY server ./server
COPY scripts ./scripts
# The order endpoints. They were written for a serverless host, and this image
# mounts the same two handlers so the sales page's buy button and Stripe's
# webhook have somewhere to land (see the note in server/routes.ts).
COPY api ./api

# VITE_BASE is left at "/" because the container serves the app from its own
# root. A build for a project page on GitHub Pages sets it in that workflow.
RUN npm run build

FROM node:22-bookworm-slim AS runtime

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=5181 \
    BROWSER_PATH=/usr/bin/chromium \
    DATA_DIR=/data \
    SA_PERSIST_DIR=/data/audits \
    SERVE_UI=/app/dist

RUN apt-get update \
  && apt-get install -y --no-install-recommends \
     chromium \
     ca-certificates \
     fonts-liberation \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force

COPY --from=build /app/dist ./dist
COPY server ./server
COPY src ./src
# The runtime, not just the build: `server/routes.ts` imports these two
# handlers, and an image without them crashes on boot with ERR_MODULE_NOT_FOUND
# for /app/api/checkout.js — which took the whole engine down, not just the
# order button, because the audit routes are imported from the same file.
COPY api ./api

# The audit store, the operator key and the share links all live under /data.
# Owned by the unprivileged user the process runs as, or the first audit would
# fail to write its own evidence.
RUN mkdir -p /data/audits && chown -R node:node /data

USER node
EXPOSE 5181

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 5181) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

# TypeScript is executed directly, exactly as `npm start` does it: the server
# and the shared modules under `src/shared` are one program, and a build step
# would have to reproduce that layout before it could run.
CMD ["node", "--import", "tsx", "server/index.ts"]
