# The Next.js app as a standalone Node server. Build from the repo root:
#
#   docker build -f apps/web/Dockerfile --build-arg SITE_URL=https://meeplewall.com \
#     --build-arg NEXT_PUBLIC_TURNSTILE_SITE_KEY=<the widget's site key> -t meeplewall-web .
#
# SITE_URL is needed at build time because static pages are rendered then; give the container the
# same value. NEXT_PUBLIC_TURNSTILE_SITE_KEY is inlined into the client bundle; the build fails
# without it unless SITE_URL is localhost or under .invalid, which fall back to Cloudflare's test
# key. GIT_COMMIT_SHA is optional: given the deployed commit (`--build-arg GIT_COMMIT_SHA=$(git
# rev-parse HEAD)`), it becomes Next's deployment id, so asset URLs carry `?dpl=<sha>` and a page
# from another build reloads instead of navigating. NEXT_PUBLIC_SENTRY_DSN is optional: given the
# web project's DSN, the server and the browser report errors to Sentry;
# without it nothing of Sentry starts. SENTRY_ORG and SENTRY_PROJECT name where source maps go, and
# the upload token is a BuildKit secret, never a build arg, so it stays out of the image's history:
#
#   docker build ... --build-arg NEXT_PUBLIC_SENTRY_DSN=<dsn> --build-arg SENTRY_ORG=<org> \
#     --build-arg SENTRY_PROJECT=<project> --secret id=sentry_auth_token,env=SENTRY_AUTH_TOKEN ...
#
# Without the secret no map is uploaded; the browser's maps are deleted from the image either way.
# NEXT_PUBLIC_UMAMI_SCRIPT_URL and NEXT_PUBLIC_UMAMI_WEBSITE_ID are optional, both or neither: given
# the self-hosted Umami's tracker address and the website's id, every page loads the tracker and
# counts its views; without them no tracker loads.
#
#   docker build ... --build-arg NEXT_PUBLIC_UMAMI_SCRIPT_URL=https://umami.example.com/script.js \
#     --build-arg NEXT_PUBLIC_UMAMI_WEBSITE_ID=<website id> ...
#
# At runtime it reads every variable in apps/web/.env.example but the build-only ones, and serves
# GET /healthz on PORT.

# Node's current LTS line. Pin the exact release, never a floating tag.
FROM node:26.15.0-trixie-slim AS build
# The version in the root packageManager. Node 26 ships no corepack.
RUN npm install --global --no-fund --no-audit pnpm@12.29.0
WORKDIR /repo
COPY . .
# Installs and builds only the app and the workspace packages it depends on.
RUN pnpm install --frozen-lockfile --filter "@meeplewall/web..."
ARG SITE_URL
ARG NEXT_PUBLIC_TURNSTILE_SITE_KEY
ARG GIT_COMMIT_SHA
ARG NEXT_PUBLIC_SENTRY_DSN
ARG SENTRY_ORG
ARG SENTRY_PROJECT
ARG NEXT_PUBLIC_UMAMI_SCRIPT_URL
ARG NEXT_PUBLIC_UMAMI_WEBSITE_ID
# The token is read from the mounted secret for this one command, and is absent when no secret is
# given.
RUN --mount=type=secret,id=sentry_auth_token,required=false \
  SENTRY_AUTH_TOKEN="$(cat /run/secrets/sentry_auth_token 2>/dev/null || true)" \
  SITE_URL="$SITE_URL" NEXT_PUBLIC_TURNSTILE_SITE_KEY="$NEXT_PUBLIC_TURNSTILE_SITE_KEY" \
  GIT_COMMIT_SHA="$GIT_COMMIT_SHA" NEXT_PUBLIC_SENTRY_DSN="$NEXT_PUBLIC_SENTRY_DSN" \
  SENTRY_ORG="$SENTRY_ORG" SENTRY_PROJECT="$SENTRY_PROJECT" \
  NEXT_PUBLIC_UMAMI_SCRIPT_URL="$NEXT_PUBLIC_UMAMI_SCRIPT_URL" \
  NEXT_PUBLIC_UMAMI_WEBSITE_ID="$NEXT_PUBLIC_UMAMI_WEBSITE_ID" \
  pnpm --filter "@meeplewall/web..." build

FROM node:26.15.0-trixie-slim
ENV NODE_ENV=production
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
WORKDIR /app
# The standalone bundle keeps the monorepo layout, so the server sits at apps/web/server.js. It
# serves .next/static and public itself once they are copied beside it.
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
# The slim image has no curl, so the probe uses Node's fetch.
HEALTHCHECK --interval=10s --timeout=5s --start-period=20s --retries=3 \
  CMD ["node", "-e", "fetch(`http://127.0.0.1:${process.env.PORT}/healthz`).then((response) => process.exit(response.ok ? 0 : 1), () => process.exit(1))"]
CMD ["node", "apps/web/server.js"]
