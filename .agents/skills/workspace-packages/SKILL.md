---
name: workspace-packages
description: >-
  How a workspace package in this pnpm monorepo is wired. Read before creating
  a package under apps/ or packages/, before editing a package's tsconfig, its
  package.json scripts or exports, the root turbo.json, biome.jsonc or the
  project's Biome plugins in lint/plugins/, and before changing CI. Covers the shared
  tsconfig, why packages build to dist/ and every check depends on ^build, the
  vendor islands Biome enforces, and the app-layer import boundary.
---

# Workspace packages

## Layout

- `apps/*`: the deployable apps (`web`, `sync-worker`, `image-processor`).
- `packages/*`: shared code. `packages/config` (`@meeplewall/config`) holds only `tsconfig.base.json`.
- `docs/system-map` (`@meeplewall/system-map`): Meeplewall's own map, made with the `yagram` package (`system-map`), a workspace so that its libraries and `packages/ui` stay out of the root's dependencies. Turbo hashes those into every task, so a `workspace:*` entry at the root makes each edit of that package rerun every suite.
- The root holds the tooling config: `biome.jsonc`, `lint/` (every GritQL plugin with its description, their tests, and the checks no plugin can make), `turbo.json`, `tsconfig.scripts.json`, and the two Vitest configs. The agent tree's own tooling runs in place from `.agents/scripts/` (`ci-workflows`).

## Wiring a new package

1. `tsconfig.json` extends `@meeplewall/config/tsconfig.base.json`. The base turns on `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride` and `exactOptionalPropertyTypes`. Do not relax them in a package. `tsconfig.build.json` emits to `dist/`.
2. **No lint or format config of its own.** The root `biome.jsonc` covers every file. A package that needs a different rule gets a block under `overrides` there.
3. Name the scripts `lint` (`biome lint --error-on-warnings .`), `typecheck` (`tsc --noEmit`), `build` (`tsc -p tsconfig.build.json`) and `test` (`vitest run`). Turbo runs only the scripts a package has, so a package with no `typecheck` script is silently unchecked: every package defines `lint`, `typecheck` and `build` (except `packages/ui`, below), and adds `test` with its first test. The base emits declarations and source maps on purpose; emit is switched off per invocation, never in the base.
4. One subpath export per module, each pointing at its `dist/` file (`packages/ui` points at `src/`, below; `shared-libraries`, "Every export has a subpath"); Biome's `noBarrelFile` rejects a re-export file. List the new subpaths in the `shared-libraries` catalogue, or `pnpm validate` fails.
5. Add `@meeplewall/config` as a `workspace:*` dev dependency, and the package's third-party libraries as `catalog:` references.
6. Write its `description` in `package.json`, and give it a place in `docs/system-map/workspaces.ts`: the system map shows both, and `pnpm validate:map` fails without them (`system-map`).

## Packages build to dist/, so every check depends on ^build

Each package exports compiled JavaScript and declarations from `dist/`, because the workers run on plain Node, which refuses to strip types from a file under `node_modules`, where pnpm puts every workspace package. So `turbo.json` makes `build`, `typecheck` and `test` depend on `^build`: a check of a package first builds the packages it imports, and a change to one rebuilds and rechecks its dependents. This replaces the shared tree's `transit` task, which is for packages that export TypeScript source: this project deviates from it on purpose.

`pnpm typecheck` and `pnpm test` therefore build what they need. A stale `dist/` cannot leak into a check, since turbo rebuilds it when its sources change.

`lint` has no dependency: Biome reads syntax only.

**`packages/ui` is the one exception.** It holds CSS and calls `next/font/local`, which only Next's compiler can run, so it exports its `src/` files, has no `build` script, and `apps/web` lists it in `transpilePackages`. Its tsconfig resolves as `Bundler`, since nothing but a bundler loads it.

## What Biome enforces here

The root `pnpm lint` runs `biome check` over the whole repository, then the scripts in `lint/`: `check-source-markers.mts`, `check-folders.mts` (`component-structure`, "Folders by concern") and `check-styles.mts`, which fails on what VS Code warns of in a stylesheet and Biome does not know. Every plugin is described in `lint/plugins/<name>.md`. Those only this project has:

- `no-type-assertion.grit`: no `as` cast and no `<T>` assertion; `as const` is allowed. Biome has no type-aware lint, so the typescript-eslint `no-unsafe-*` family the project used before has no equivalent: `noExplicitAny`, the strict base and schema parsing at every boundary carry that weight.
- `vendor-*.grit`: each SDK is imported by the one package that wraps it: `sharp` by `image-pipeline`, `three` by `renderer`, `@aws-sdk/*` by `storage`, `fast-xml-parser` by `boardgamegeek`, `pg` by `db`. Tests may import `sharp` to inspect an output. A new SDK gets a plugin and an override block in the same change.

`noProcessEnv` is lifted only for the apps' env modules, config files, scripts and tests, and for the two package test helpers that read `CI` (`env-config`, "Only apps have env files"). A package has no env file and reads no env var. `.agents/` is formatted by its source repository and excluded, as are drizzle-kit's migrations.

## External data

Anything from outside the type system (an API response, a file, a database row, `JSON.parse`) goes through a Zod schema at the boundary. Consume the schema's inferred type downstream. A cast would hide exactly the shape mismatch the schema exists to catch.

## Root scripts

`tsconfig.scripts.json` typechecks `.agents/scripts/` and the root configs (`pnpm typecheck:scripts`, run by `pnpm typecheck`). It turns off `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`, which the rest of the repo keeps: the shared tree's scripts are written to its source repository's base and are not edited here.

## Versions

New dependencies follow `package-management`. Every third-party entry is a `catalog:` reference into `pnpm-workspace.yaml`. Node is pinned in `.nvmrc`, which CI reads and the Dockerfiles repeat; pnpm by `packageManager`. Node 26 ships no corepack, so the Dockerfiles install pnpm with `npm install --global pnpm@<version>` and CI uses `pnpm/action-setup`, which reads `packageManager`. Bump all three in one change.

To give a package a library the catalog already lists, write the `catalog:` reference into its `package.json` by hand and run `pnpm install`. `pnpm add --save-catalog-name=dev <name>` re-resolves the newest release and rewrites the existing catalog range for every package, which is an upgrade, not an addition.

Vitest takes `vite` as a peer, so the root and every workspace that runs Vitest list `vite` from `catalog:dev` beside it. Run `pnpm peers check` after adding any tool with a `vite` peer.

`injectWorkspacePackages: true` is set in `pnpm-workspace.yaml`. Changing a setting that alters the `node_modules` layout makes `pnpm install` purge `node_modules`, and without a TTY it aborts with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY`. Run `pnpm install --config.confirmModulesPurge=false` once.

## CI

The workflows follow `ci-workflows`: `ci.yml` detects what a PR affects and calls `ci-repo.yml` (Biome and the marker check, the agent docs, the spec proofs, the system map's check and build, the root scripts, the security audit) and `ci-app.yml` (turbo's `lint` and `typecheck`, the migration drift check and `test` against the compose Postgres 19 and minio, and the three Docker builds). A push to `main` and a manual run check everything. `security-audit.yml` reports standing advisories weekly.
