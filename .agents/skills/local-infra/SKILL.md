---
name: local-infra
description: >-
  The local development services. Read before starting Postgres or minio,
  before editing docker-compose.yml, and before adding or upgrading any
  container image. Covers how to bring the stack up, what each service stands
  in for, and why every image is pinned to an exact tag.
---

# Local infrastructure

`docker-compose.yml` is for local development only. It is not a deployment artifact.

| Service    | Stands in for                                   | Ports                      |
| ---------- | ----------------------------------------------- | -------------------------- |
| `postgres` | the app's cache and store                       | `5433`                     |
| `minio`    | Cloudflare R2 (S3-compatible)                   | `9000` API, `9001` console |
| `umami`    | the self-hosted Umami (`measurement` profile)   | `3001`                     |

```bash
docker compose up -d --wait postgres minio && docker compose run --rm minio-init
```

Both services have healthchecks, so `docker compose ps` reports `healthy` once they are ready. The credentials in the compose file are local-only defaults.

`umami` (`ghcr.io/umami-software/umami:3.5.1`) and its one-shot `umami-db-init`, which creates an `umami` database in the compose Postgres, start only with `docker compose --profile measurement up -d --wait umami`; a plain `up` leaves them out. Its `APP_SECRET` is a local-only literal, and telemetry and the update check are off, so it calls nothing outside. How to try it is in `.agents/skills/vendor-umami/SKILL.md`, "Test mode".

`minio-init` is a one-shot service: it waits for minio to be healthy, creates the `meeplewall` bucket if it is missing and makes its objects publicly readable, matching R2 behind its public URL. minio answers cross-origin GETs with CORS headers by default; the production R2 bucket needs a CORS rule allowing GET from the site's origin, since the game page and the collection views load covers with `crossOrigin="anonymous"` for the flat view and the 3D texture alike. It exits once done, so `docker compose ps` does not list it. It reuses the minio image for the `mc` client bundled inside it, so there is no second image to pin. The `STORAGE_*` values in each app's `.env.example`, and `COMPOSE_STORAGE_OPTIONS` (`@meeplewall/storage/testing/compose`) that the storage suites use, point at this bucket. CI runs the same two commands (`ci-app.yml`).

The database suites run against that Postgres (`packages/db`, `packages/collection-sync`, `apps/image-processor`, and the `apps/web` route suites), so CI and local dev share one pinned Postgres image. They read no env var: they connect to `COMPOSE_DATABASE_URL` (`@meeplewall/db/testing`), the compose address on `localhost:5433`, and skip when nothing answers there. If something else already holds port 5433, free it before the gate. To let a container reach it, attach it to the compose network with the `postgres` alias: `docker run -d --network meeplewall-dev_default --network-alias postgres -p 5433:5432 -e POSTGRES_USER=meeplewall -e POSTGRES_PASSWORD=meeplewall -e POSTGRES_DB=meeplewall -v meeplewall-pg19-spare:/var/lib/postgresql postgres:19.0-trixie`.

## App images

Each deployable app has an `apps/<app>/Dockerfile`, built from the repo root. Its build context is filtered by the root `.dockerignore`, which keeps out `node_modules`, `dist`, and every `.env*` file at any depth. Do not use a per-Dockerfile `<name>.dockerignore`: only BuildKit reads it, and the classic builder then copies the local `node_modules` and the install fails.

**Production builds these Dockerfiles where it runs.** We publish no images, so there is no registry push, no publish workflow and no production compose file; CI only proves each Dockerfile still builds. A Dockerfile change must keep building from the repo root with no extra context, since that is all a host gives it.

**When the database suites stall or fail with `ECONNRESET` through a localhost port,** the fault is the Docker Desktop port proxy (a VPN makes it worse), and untouched suites fail the same way. Run the gate in Linux instead: start the stack under its own project (`docker-compose -p <name> ...`, with an override file that sets `ports: !reset []`), stream the source in with `git ls-files -co --exclude-standard | tar -cf - -T -` into a volume, and run `node:26.15.0-trixie-slim` on the project network with `postgres` and `minio` as hostnames. Put the pnpm store outside the volume root, or `pnpm format` scans it. This also reproduces CI's fresh checkout with no `dist/`.

If `docker compose` reports `unknown shorthand flag: 'f'`, the compose CLI plugin is not registered in that shell. Docker Desktop on Windows also ships a standalone `docker-compose` binary that takes the same arguments.

## Pin every image to an exact tag

Never `:latest` or another floating tag. Otherwise two machines can run different builds with no diff to explain it, and `docker compose pull` can swap the image under an existing volume. A new image starts on its latest stable release (see `.agents/skills/package-management/`), pinned exactly.

A bare major such as `postgres:19` floats too. Postgres is pinned to minor and Debian release (`19.0-trixie`), because the plain `19.0` tag moves when the official image switches its base OS. Postgres 19 is the only supported major, locally, in CI and in production; nothing runs or tests against 18 or older. Since 18 the image keeps its data in a versioned folder under `/var/lib/postgresql`, so the volume mounts that parent, and each major gets its own volume name (`postgres19-data`): a major bump starts empty, since local data is seeded or fetched from BGG again, and leaves the old volume for `docker volume rm`.

## minio comes from pgsty

MinIO no longer publishes a public image: its Docker Hub namespace is gone and `quay.io/minio/minio` refuses anonymous pulls, so a `docker login` does not help CI. The image is `pgsty/minio`, a maintained community build on Docker Hub that keeps the same entrypoint and bundles `mc`. "Latest stable" means its newest `RELEASE.*` tag without an `-amd64` or `-arm64` suffix (those are single-arch). A machine that pulled the old quay image before the cutoff still has it cached, so a local `up` working proves nothing about CI: check a new tag with `docker manifest inspect`.
