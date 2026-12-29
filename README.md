# Meeplewall

Board game collections from BoardGameGeek, shelved as 3D boxes, at
**[meeplewall.com](https://meeplewall.com/)**. Enter a BGG username and Meeplewall imports the
collection, then shows each game as a box you can browse, open and turn over.

The source code is MIT licensed (see [LICENSE](LICENSE)). Game data, names and box art
belong to BoardGameGeek and the games' publishers and are not covered by that license.
Meeplewall is not affiliated with or endorsed by BoardGameGeek.

## Layout

A pnpm workspaces monorepo. Each workspace below has an `AGENTS.md` with its own rules.

| Workspace                  | What it is                                                         |
| -------------------------- | ------------------------------------------------------------------ |
| `apps/web`                 | the Next.js site                                                   |
| `apps/sync-worker`         | imports BGG collections; the only process that calls BGG           |
| `apps/image-processor`     | turns BGG covers into box textures and uploads them                |
| `packages/boardgamegeek`   | the BGG client and the box-size cross-check                        |
| `packages/collection-sync` | queues and runs collection syncs                                   |
| `packages/db`              | the Drizzle schema, migrations and repositories over Postgres      |
| `packages/jobs`            | the job queue, graphile-worker in our Postgres                     |
| `packages/image-pipeline`  | image processing over Sharp                                        |
| `packages/renderer`        | the Three.js game box and its React wrapper                        |
| `packages/storage`         | the S3-compatible client for R2 and the local minio                |
| `packages/ui`              | the design system: components, icons, fonts and colours            |
| `packages/live-updates`    | the streams that tell a waiting page of a change                   |
| `packages/error-report`    | what every error report drops before it is sent                    |
| `packages/worker-runtime`  | logging, health checks and the process lifecycle the workers share |
| `packages/config`          | the shared TypeScript base config                                  |

The product goals and the look are in [`docs/PLAN.md`](docs/PLAN.md). The
**[system map](https://themetalfleece.github.io/meeplewall/#tour)** follows one user through the site, plays
what happens step by step, and draws how the workspaces depend on each other. Its source is `docs/system-map`, made with the
[yagram](https://github.com/themetalfleece/yagram) package. `pnpm map:dev` opens it
locally, `pnpm validate:map` compares it with the code, and
`pnpm map:diff --compare main` lists what a branch changes in it. While `pnpm map:dev` runs, a
bar at the top of the page takes questions, and your own coding agent draws the answer into the page.

## Developing

Requires the Node release in `.nvmrc` (26) and pnpm at the version `packageManager` pins in
`package.json` (`npm install --global pnpm@<version>`: Node 26 ships no corepack). Postgres runs
as version 19 from `docker-compose.yml`.

```bash
pnpm install
docker compose up -d --wait postgres minio && docker compose run --rm minio-init   # Postgres 19 and an R2 stand-in
```

Copy each app's `.env.example` to `.env.local` beside it and fill it in; the app's `AGENTS.md`
says which values matter locally. Then:

```bash
pnpm build                               # every package and app
pnpm --filter @meeplewall/web dev        # the site
pnpm --filter @meeplewall/sync-worker dev
pnpm --filter @meeplewall/image-processor dev
```

For a collection to look at without calling BGG, fill `/u/seed-user` with over a hundred games on
every shelf. Their covers are drawn by the script, since the real ones belong to their publishers:

```bash
pnpm --filter @meeplewall/sync-worker migrate
pnpm --filter @meeplewall/sync-worker seed
pnpm --filter @meeplewall/image-processor seed-covers
```

Before sending a change, run the gate in this order. CI runs the same checks:

```bash
pnpm format && pnpm lint && pnpm typecheck && pnpm test
SITE_URL=https://ci.invalid pnpm build
pnpm validate
```

## Running it yourself

Each app builds from its own Dockerfile, with the repo root as the build context, and runs on
anything that runs containers. No images are published; CI only checks that every Dockerfile still
builds. Give all three apps the same Postgres 19 and the same S3-compatible bucket. The bucket needs a
CORS rule allowing `GET` from the site's origin, since the game page and the collection views load
covers with `crossOrigin="anonymous"`; without it every cover falls back to its title card:

| App               | Dockerfile                        | Role                                                | Health check           |
| ----------------- | --------------------------------- | --------------------------------------------------- | ---------------------- |
| `web`             | `apps/web/Dockerfile`             | the Next.js site, on port 3000                      | `GET /healthz` on 3000 |
| `image-processor` | `apps/image-processor/Dockerfile` | turns BGG covers into box textures and uploads them | `GET /healthz` on 8080 |
| `sync-worker`     | `apps/sync-worker/Dockerfile`     | imports BGG collections; one runs, behind a lock    | `GET /healthz` on 8081 |

Each health check answers 200 while the process runs and Postgres responds, and each image's
`HEALTHCHECK` polls it. The images run as the non-root `node` user. Logs are one JSON object per
line on stdout and stderr, filtered by `LOG_LEVEL`. Both workers apply database migrations on
start and the web app never does, so every release deploys the sync worker first and the web app
only once the sync worker is healthy: the web app's reads expect the new schema, and every game
request reads the game marks table `0009` adds. When a release adds a constraint the older sync
worker can break, as the box size checks do, deploy the image processor after the sync worker,
since both migrate on start, and have the old sync worker stopped before the new one starts: a new
one is healthy once it has migrated, while the old one may still be finishing a job.

### What the apps expect around them

- **Cloudflare in front of the web app, and no other way in.** The per-IP caps trust
  `CF-Connecting-IP`, which anyone could forge if the app were reachable directly.
- **Your own privacy page.** `apps/web/src/app/privacy/page.tsx` describes meeplewall.com: who runs it,
  who receives data and how long logs and backups are kept. Change it to what you do before you
  serve a copy to others.

### An example

Any host that builds a Dockerfile works. One way:

1. Create a Postgres 19 database, and a bucket at your storage provider.
2. Build three images from the repository's root, each with its Dockerfile from the table above.
3. Give each the variables below. What the table calls a build arg is one of its build, and a
   BuildKit secret is mounted there.
4. Point your domain at port 3000 of `web`. The workers need no domain.
5. Deploy the sync worker, wait until it is healthy, then the image processor and the web app. The new
   sync worker waits for the old one's lock, so either may start or stop first.

### Environment

Every variable is required except the `GIT_COMMIT_SHA` build arg and the Sentry and Umami ones, and
only one falls back to a default: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` takes Cloudflare's test key in a build whose `SITE_URL`
is localhost or under `.invalid`, and a deployed build without it fails. Each app's `.env.example` describes its values.

| Variable                         | web | image-processor | sync-worker | Notes                                                  |
| -------------------------------- | :-: | :-------------: | :---------: | ------------------------------------------------------ |
| `SITE_URL`                       |  ✓  |                 |             | the site's address; also a build arg                   |
| `DATABASE_URL`                   |  ✓  |        ✓        |      ✓      | the shared Postgres                                    |
| `STORAGE_PUBLIC_BASE_URL`        |  ✓  |        ✓        |             | the bucket's public URL                                |
| `STORAGE_ENDPOINT`               |     |        ✓        |             | on R2, `https://<account id>.r2.cloudflarestorage.com` |
| `STORAGE_ACCESS_KEY_ID`          |     |        ✓        |             | a key with read and write on the bucket                |
| `STORAGE_SECRET_ACCESS_KEY`      |     |        ✓        |             |                                                        |
| `STORAGE_BUCKET`                 |     |        ✓        |             |                                                        |
| `STORAGE_FORCE_PATH_STYLE`       |     |        ✓        |             | `false` for R2                                         |
| `INTERNAL_REVALIDATE_SECRET`     |  ✓  |        ✓        |      ✓      | the same value in all three                            |
| `WEB_INTERNAL_URL`               |     |        ✓        |      ✓      | where each worker reaches `web`                        |
| `IMAGE_PROCESSOR_HEALTH_PORT`    |     |        ✓        |             | `8080`                                                 |
| `BGG_USER_AGENT`                 |     |                 |      ✓      | names the app and a contact                            |
| `BGG_API_TOKEN`                  |     |                 |      ✓      | from boardgamegeek.com/applications                    |
| `SYNC_WORKER_HEALTH_PORT`        |     |                 |      ✓      | `8081`                                                 |
| `LOG_LEVEL`                      |  ✓  |        ✓        |      ✓      | `info`, `warn` or `error`                              |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` |  ✓  |                 |             | your Turnstile widget's site key; a build arg only     |
| `TURNSTILE_SECRET_KEY`           |  ✓  |                 |             | the widget's secret; never a test secret               |
| `IP_HASH_SECRET`                 |  ✓  |                 |             | 32 characters or more: `openssl rand -hex 32`          |
| `GIT_COMMIT_SHA`                 |  ✓  |                 |             | optional; the deployed commit; a build arg only        |
| `NEXT_PUBLIC_SENTRY_DSN`         |  ✓  |                 |             | optional; the web project's DSN; a build arg only      |
| `SENTRY_ORG`, `SENTRY_PROJECT`   |  ✓  |                 |             | optional; where source maps go; build args only        |
| `SENTRY_AUTH_TOKEN`              |  ✓  |                 |             | optional; the upload token; a BuildKit secret only     |
| `NEXT_PUBLIC_UMAMI_SCRIPT_URL`   |  ✓  |                 |             | optional, with the id; the tracker; a build arg only   |
| `NEXT_PUBLIC_UMAMI_WEBSITE_ID`   |  ✓  |                 |             | optional, with the URL; Umami's id; a build arg only   |
| `SENTRY_DSN`                     |     |        ✓        |      ✓      | optional; that worker's own Sentry project's DSN       |
| `SENTRY_RELEASE`                 |     |        ✓        |      ✓      | optional; the deployed commit, each report's release   |

The web image renders its static pages at build time, so pass `SITE_URL` as a build arg as well
as a runtime variable, with the same value. It also inlines the public Turnstile site key, so pass
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` as a build arg:
`docker build -f apps/web/Dockerfile --build-arg SITE_URL=https://example.com --build-arg NEXT_PUBLIC_TURNSTILE_SITE_KEY=<site key> .`

Pass the deployed commit as the optional `GIT_COMMIT_SHA` build arg too
(`--build-arg GIT_COMMIT_SHA=$(git rev-parse HEAD)`): it becomes Next's deployment id, so every
asset URL carries `?dpl=<sha>`, and a visitor whose page came from the previous build reloads on
their next navigation instead of loading this build's data into the old page. Letters, digits,
hyphens and underscores only, or the build fails. Without it the build works as before, with no
`?dpl=`.

Error reporting is off unless the build is given the web project's Sentry DSN as the
`NEXT_PUBLIC_SENTRY_DSN` build arg; the server then logs `Error reporting` with `sentry: "on"` at
`info` as it starts, and `"off"` without one. Reports are scrubbed of usernames, IP addresses,
cookies, headers, query strings and bodies before they leave (`@meeplewall/error-report`). To
upload source maps as well, pass `SENTRY_ORG` and `SENTRY_PROJECT` as build args and the upload
token as a BuildKit secret, never a build arg, which the image history would keep:
`docker build ... --secret id=sentry_auth_token,env=SENTRY_AUTH_TOKEN`. The upload names the
release after `GIT_COMMIT_SHA`. Without the secret nothing is uploaded, and the browser's maps are
deleted from the image either way. `.agents/skills/vendor-sentry/` has the rest.

Each worker reports to its own Sentry project once given its DSN as the runtime variable
`SENTRY_DSN`, and names the release after `SENTRY_RELEASE` when that is set too, so pass the
deployed commit there. Without a DSN it reports nothing and loads no Sentry code. Its `started`
line says which, with `sentry: "on"` or `"off"`. A worker reports its crash, a job's last failed
attempt (an earlier one is retried and logged as a warning; the cover sweep's daily retry of a
spent cover is not reported again) and a dropped idle database
connection, scrubbed as the web app's are. The worker images run Node with
`--enable-source-maps`, so stacks name the TypeScript source.

Page views are counted only when the build is given both Umami build args: the self-hosted
Umami's tracker address as `NEXT_PUBLIC_UMAMI_SCRIPT_URL` (such as `https://umami.example.com/script.js`)
and the website's id from its settings as `NEXT_PUBLIC_UMAMI_WEBSITE_ID`. One without the other, or
a malformed one, fails the build. The server logs `Page views` with `umami: "on"` or `"off"` at
`info` as it starts. Every page then loads the tracker once it is interactive and sends one view
per route: the path without its query, a not-found page as `/[unmatched]`; it sets no cookie and
stores nothing in the browser, counts only on `SITE_URL`'s host and nothing under Do Not Track.
`.agents/skills/vendor-umami/` has how to run, harden and prune Umami itself.
