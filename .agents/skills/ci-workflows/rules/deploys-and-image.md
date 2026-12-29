---
title: Deploys and the image
tags: deploy, docker, oidc
---

## Deploys and the image

### Deploys are per app and opt-in

Each deployable app has its own `deploy-<app>.yml`, which builds the app's images, pushes them to the registry and dispatches the deploy.

- **A push to the default branch builds only when the detector selects `@scope/web#build`** between `github.event.before` and the pushed commit. Pushes to a dedicated deploy branch pattern and manual runs always build.
- **The build's inputs are exact.** They exclude tests, every vitest config (`vitest.integration.config.*` too, or editing a test's setup redeploys the app) and Markdown, and `.dockerignore` keeps all three out of the build context at every depth. Keep the two in step: a file the inputs skip must not reach `next build`, or a change to it merges without a Docker build. A new root file the Dockerfile copies goes into the inputs too, or a change the image takes would not deploy.
- **The gate fails open.** A broken detector leaves the output empty, it falls back to `true`, and the app redeploys unchanged code rather than skipping a real change. The deploy job therefore checks that the build job succeeded explicitly.
- **A failed deploy is not retried by the next merge.** Detection covers only the commits of its own push. Re-run the failed run, or dispatch the workflow on the default branch.
- **The job holding `id-token: write` runs no `package.json` script and installs nothing.** Any step of a job holding that permission can mint the OIDC credential for the deploy role, and every `package.json` belongs to the engineers in CODEOWNERS, so its scripts are not admin-owned. The app's own `build` script runs inside `docker build`, which does not see the job's environment. Validation that needs `pnpm <script>` runs in a separate job without the permission. A new step in the privileged job calls a file under an admin-owned path, never `pnpm <script>`.

### The image is pruned to the app

The app's Dockerfile runs `turbo prune @scope/web --docker` in a `pruner` stage: the manifests of the app and its workspace dependencies go to `out/json`, their sources to `out/full`, with a lockfile cut to them. The builder installs from `out/json` before it copies any source, so a source-only change reuses the install layer. turbo comes from the lockfile, under the same release-age and integrity rules as everything else.

- **The `pruner` runs turbo as `node_modules/.bin/turbo`, never `pnpm exec turbo`.** pnpm verifies dependencies before `exec`, and once `COPY . .` has brought in every workspace manifest it installs all of them before turbo starts.
- **Anything the install layer needs from outside `out/json` busts it when it changes.** A package whose `postinstall` runs codegen has to be copied whole before the install, along with the config that codegen reads.
- **`turbo prune` copies workspace packages only**, so root files the build needs (the root `tsconfig.json`, shared root config) are copied separately.
- **The final stage holds only what runs.** It starts from a clean base image, copies the standalone output, `.next/static` and `public/` from the builder, and runs as a non-root system user that owns the copied files. It sets `NODE_ENV=production`, `NEXT_TELEMETRY_DISABLED=1`, `PORT` and `HOSTNAME=0.0.0.0`, and starts the standalone `server.js` with `node`. No package manager, no `node_modules` install and no source tree reach it.
- **Audit artifacts leave through a `FROM scratch` stage, built only with `--target`.** It copies the build manifest, the static assets and the one prerendered page the bundle check scans. Place it before the runner stage, so the runner stays the default build target and nothing used for auditing ships.
- **The image never sees test tooling.** An app file that imports the shared test setup fails the Docker build, since the import cannot resolve there, while the local build passes. Add the file to `.dockerignore`; never copy test setup into the image.

### CI typechecks without Next's generated files

The lint and typecheck job runs straight after install, so `next-env.d.ts` and `.next/types` do not exist there, though they do on any machine that has run `next dev`. A type only those files supply, such as an `*.svg` or image module declaration, passes locally and fails CI.

Ambient types belong in `types/` at the repo root, listed in `tsconfig.base.json` under `files`. To reproduce CI, typecheck the app with `next-env.d.ts` and `.next` excluded.

`next build` generates `next-env.d.ts` before it typechecks, so a Docker build always has Next's declarations. It fails differently: a Dockerfile that copies an explicit list of paths needs a `COPY` line for any new root folder the build reads, such as `types/`, or the build fails its typecheck while the lint job passes.

### A PR's Docker build skips the build typecheck

`ci-app.yml` passes a flag (`SKIP_BUILD_TYPECHECK=true`, say) on `pull_request` events only, which sets `typescript.ignoreBuildErrors` in `next.config.ts` and saves `next build`'s TypeScript pass on every leg.

- **It is safe because the app's `typecheck` script runs `next typegen` before `tsc`**, so the typecheck job checks the same files the build would.
- **Keep `next typegen` in that script.** Without it a fresh checkout has no `.next/types`, and `tsc` silently skips `validator.ts`, the only check that layout and route-handler exports match Next's contract (a route handler typing `params` as a plain object instead of a `Promise`, say). A page's props are typed `& any` in that file, so neither check catches a page's `params` type.
- **`next typegen` loads `next.config.ts`.** When the config throws without a required env var, pin that var for the `typegen` command alone, so `pnpm typecheck` and the pre-push hook run without a local env file. This is sound only while the generated types are the same for every environment. Never pin it for `dev` or `build`, where a missing value must fail.
- **Pass the same value to every `build-push-action` step of the job**, or the artifact export misses the builder's cached layers and builds again.
- **The merge queue and the nightly run do not skip**, and the deploy workflow and a local `pnpm build` leave the flag unset, so they all still typecheck. That pass is the only check of the pruned image: a type error that exists only there, such as a type-only import of a file `.dockerignore` drops, passes the PR and fails in the merge queue, never on the default branch. Pushes that bypass CI keep the pass too.

**The image never writes Turbopack's build cache.** The Dockerfile turns off `experimental.turbopackFileSystemCacheForBuild` through an env flag: no build starts from a previous container's `.next/cache`, so writing it costs time for nothing. A local `pnpm build` keeps it.

### Every environment builds on a PR

`ci-app.yml`'s build job matrixes over every environment (`staging`, `production`), because `NEXT_PUBLIC_*` are inlined at build time and each environment prerenders from a different config. The client-JS budget runs on the `production` leg only: it is what ships. Scope the buildx GHA cache per environment, or the legs overwrite each other.
