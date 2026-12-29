# The sync worker. Build from the repo root:
#
#   docker build -f apps/sync-worker/Dockerfile -t meeplewall-sync-worker .
#
# It reads every variable in apps/sync-worker/.env.example, and serves GET /healthz on
# SYNC_WORKER_HEALTH_PORT. Run exactly one: its BGG rate limit is per process.

# Node's current LTS line. Pin the exact release, never a floating tag.
FROM node:26.15.0-trixie-slim AS build
# The version in the root packageManager. Node 26 ships no corepack.
RUN npm install --global --no-fund --no-audit pnpm@12.29.0
WORKDIR /repo
COPY . .
# Installs and builds only the worker and the workspace packages it depends on.
RUN pnpm install --frozen-lockfile --filter "@meeplewall/sync-worker..."
RUN pnpm --filter "@meeplewall/sync-worker..." build
# A self-contained copy with production dependencies only, workspace packages included.
RUN pnpm --filter @meeplewall/sync-worker deploy --prod /deploy

FROM node:26.15.0-trixie-slim
ENV NODE_ENV=production
# Stacks in the logs and in error reports name the TypeScript source lines: tsc's maps ship beside
# each file of dist/, the workspace packages' included.
ENV NODE_OPTIONS=--enable-source-maps
WORKDIR /app
COPY --from=build --chown=node:node /deploy ./
USER node
# The slim image has no curl, so the probe uses Node's fetch.
HEALTHCHECK --interval=10s --timeout=5s --start-period=30s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.SYNC_WORKER_HEALTH_PORT}/healthz`).then((response) => process.exit(response.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "dist/main.js"]
