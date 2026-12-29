---
name: env-config
description: >-
  How environment variables and package configuration are declared, resolved
  and consumed. Read before adding an env var, before reading process.env
  anywhere, before giving a package a new setting, and before wiring a
  server-only secret or a new app. Explains why packages take a typed config
  from #app-config/* instead of reading env vars, why only apps have env
  files, why the app resolves that config at build time, and why missing
  vars must fail loudly.
---

# Environment configuration

## Packages take config, the app reads the env

Packages know nothing about env vars. Each package that needs settings declares a typed config and reads it from a module the app provides:

| Package           | Config type                                 | App module             |
| ----------------- | ------------------------------------------- | ---------------------- |
| `@scope/core`     | `CoreConfig` (`@scope/core/config`)         | `#app-config/core`     |
| `@scope/database` | `DatabaseConfig` (`@scope/database/config`) | `#app-config/database` |
| `@scope/checkout` | `CheckoutConfig` (a feature's own config)   | `#app-config/checkout` |

The table is an example; the project's packages are listed in its root `AGENTS.md`.

**Keep the required fields few.** In `CoreConfig` only the settings every app needs (such as `environment`) are required. Every other setting is optional and turns on the feature that reads it: no `siteUrl` means `getSiteUrl()` throws by name where something calls it. So a second app (a docs site, say) configures core with only what it uses.

**A shared setting has one owner.** The environment belongs to core, and other packages read it from `@scope/core/config`. Only a package's own settings go in its config. Two sources for the environment could disagree.

**The environment vocabulary lives apart from the config.** The `Environment` type, `isEnvironment` and helpers that need no config go in `@scope/core/environment`, which reads no config. An app config module imports them from there, never from `@scope/core/config`: that module imports the app config back, and the cycle would only work as long as nothing in it reads a value at load. Import `CoreConfig` with `import type`, which leaves no runtime edge.

Settings only the app uses (analytics options, a support-widget id, the app version) are read in `apps/web/config/` and passed as props to the packages that take them.

## The app resolves its config at build time

The app has one config module per workspace package or feature (`apps/web/config/packages/core.ts`, `apps/web/config/features/checkout.ts`). With the other files in `apps/web/config/` they are the **only** place that reads `process.env` for app config.

Each read is a literal `process.env.X`, because Next.js inlines `NEXT_PUBLIC_*` into client bundles only on literal reads. Parse the raw value with shared readers (`readValue`, `requireValue`, `readBoolean`, `readList` in `@scope/core/envValue`), which any app can reuse. A list a package accepts is exported by that package, so the allowed values passed to `readList` come from it.

`next.config.ts` maps each `#app-config/*` specifier to its file with `turbopack.resolveAlias`. There is no boot step and no side-effect import. Do not move this to `instrumentation.ts`: `register()` does not run in `next build`'s prerender workers, and `use cache` functions run in an isolated module registry, so a value set at runtime boot is missing in both. A build-time alias is there everywhere.

The specifiers start with `#` because they are not packages. Node reserves `#` for the package.json `imports` field and no npm name can start with one, so a `#app-config/*` import can never be mistaken for, or clash with, an installed package. Do not use `~` (it reads as a repo-root path, and npm rejects it in a package name) or a `virtual:` prefix (webpack and Turbopack parse it as a URL scheme). No workspace package declares an `imports` field, so the alias and the tsconfig `paths` are what resolve them.

A new app does the same: provide a module per package it uses, alias the specifiers in its bundler, and check each module against the package's type with an annotation.

```ts
// apps/web/config/packages/core.ts
import type { CoreConfig } from "@scope/core/config";
import { readValue, requireValue } from "@scope/core/envValue";

export const coreConfig: CoreConfig = {
  // Narrows the literal `process.env.NEXT_PUBLIC_ENVIRONMENT` with `isEnvironment`.
  environment: readEnvironment(),
  siteUrl: requireValue(
    "NEXT_PUBLIC_SITE_URL",
    process.env.NEXT_PUBLIC_SITE_URL
  ),
  apiUrl: readValue(process.env.API_URL),
};
```

## Lint enforces where `process.env` is read

The root Biome config bans `process.env` in every workspace (`noProcessEnv`). An override lists the files allowed to read it: typically `config/**`, `next.config.ts`, `scripts/**` and `*.config.{ts,mts}`. A package or feature never gets a glob.

A read that is a framework or tooling signal rather than app config takes a `// biome-ignore lint/style/noProcessEnv: <reason>` on the line above, so each exception is visible in review. Two cases:

- Read `NEXT_PHASE` only through one helper (`isBuildPrerender` in `@scope/react/next/build`).
- `NODE_ENV` stays a literal read beside the branch it gates. Behind a constant imported from another module, Turbopack still emits a dev-only dynamic import as a production chunk.

## One environment per build

When each environment (or dataset, region, tenant) has its own config file, `next.config.ts` maps one specifier, such as `@scope/config/environments/current`, to the file for `NEXT_PUBLIC_ENVIRONMENT`, and the app's core config imports that. A build carries its own environment's file and no other.

**Never import several of those files into one module and choose at runtime.** The bundler keeps every one you import, and `lazy` does not help, since it delays evaluation, not bundling. `next.config.ts` throws if the variable is unset or unknown.

`next.config.ts` validates and trims `NEXT_PUBLIC_ENVIRONMENT`, then writes the result back under the same name in `env`. The `env` value replaces the shell's in the bundle (checked under Turbopack: a shell value of `" production "` inlines as `"production"`), so the environment the app's core config reports is always the one that picked the file. One name exists for operators, CI, Docker and the app; there is no derived copy to set. A public copy of a build-only value (`NEXT_PUBLIC_DEPLOYMENT_ID` from `NEXT_DEPLOYMENT_ID`) is derived in the same `env` block.

**A list `next.config.ts` validates against is a marked duplicate.** The config cannot import workspace packages (`.agents/skills/nextjs/SKILL.md`), so the list of valid environments it checks is a second copy of the one in `@scope/core/environment`. Put a comment on the copy that names the canonical list, and change both in the same commit. A new environment added to only one of them either fails every build for it or builds and then fails at runtime.

## Feature flag overrides

## Read at call time

Read config through the package's getters (`getEnvironment()`, `getSiteUrl()`, `getApiUrl()`), never into a module-level constant, and build anything derived from one with `lazy` from `@scope/core/lazy`.

A test that patches the config only reaches code that reads it after the patch, and never a `lazy` value already built. Where a test must switch the data a `lazy` value was built from, give it a dedicated test helper that returns a fresh one rather than patching under code that has already read it.

## Tests

One shared setup file (`test-setup/appConfig.vitest.mts`) exports the alias map and the setup file path, and every Vitest config uses both. The `#app-config/*` modules then resolve to fixture files (`test-setup/appConfig.<package>.ts`), which build from the Vitest config's `env` block and reset before every test.

Change a setting with the patch helper for that package (`patchCoreConfig`, `patchDatabaseConfig`), imported from `#test-app-config/*`, which resolves to the same fixture files. The store lives on `globalThis`, so it survives `vi.resetModules()`. Never `vi.stubEnv` an app var: nothing in a package reads it.

Each package that reads app config owns a declaration-only contract beside its getters (`packages/core/src/config/config.app.ts`), a single `export declare const coreConfig: CoreConfig`. It is never bundled. A package's `tsconfig.json` maps each `#app-config/<package>` specifier its import graph reaches to that contract, so its typecheck and the editor's go-to-definition land on the contract, not on a test fixture. Only `#test-app-config/*` maps to `test-setup/`, and only where tests import the patch helpers. The app's `tsconfig.json` maps `#app-config/*` to the app's real modules, which is what checks the app against each config type.

## Never provide a default or fallback

If a required var is missing, the build must fail with a clear error that names the var, which `requireValue` gives. A fallback turns a misconfigured deploy into a silently wrong one.

One exception, for local and CI builds only: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` falls back to Cloudflare's always-pass test key when `SITE_URL` is a loopback host or under `.invalid`, so a dev or CI build needs no Cloudflare account. A production build of any other `SITE_URL` without it fails (`checkBuildEnvironment`, called from `next.config.ts`; `vendor-cloudflare-turnstile`). A new default needs the same property: it never reaches a deployed build.

## Document every var

Add each new var to `.env.example` with a descriptive comment. That file is the contract. Then read it in the app module for the package that uses it and add the field to that package's config type.

Local overrides go in `.env.local`, which is git-ignored. Developers copy `.env.example` to `.env.local` to get started.

In a monorepo the real `.env.local` used for a build lives in the app directory (`apps/web/.env.local`), not at the repo root.

Agents read and edit `.env.example`, since it is the contract and holds no secret, but never a file that may hold one. The deny list in `.agents/wrappers/claude/settings.json` names each such file at any depth: `.env`, `.env.local`, `.env.*.local`, the environment names (`.env.development`, `.env.dev`, `.env.production`, `.env.prod`, `.env.staging`, `.env.stage`, `.env.preview`, `.env.test`, `.env.ci`) and the dotenvx key files (`.env.keys`, `.env.vault`). Do not deny `.env.*` as a pattern: it also matches `.env.example`, and an allow rule cannot carve it back out, since deny wins over allow in Claude Code. The cost is that the list only covers the names it gives. A new env file that holds secrets under another name gets its own deny rule in the same change.

## Only apps have env files

A workspace package has no `.env`, `.env.local` or `.env.example`, and nothing in it loads one. Env files live in each app's directory (`apps/<app>/.env.local`, documented by `apps/<app>/.env.example`), and the app's env module (`apps/web/src/lib/config/env.ts`, `apps/<worker>/src/env.ts`) turns them into the config each package takes as arguments. So a setting has one source per app, and a secret is stored once, beside the app that uses it. A package with its own env file grows a second copy of the app's secrets that drifts, and invites code in the package to read `process.env`.

- **A package's tests take their settings from test fixtures.** Values that are not secrets, such as the compose Postgres and minio addresses, are constants in test-only modules: `COMPOSE_DATABASE_URL` from `@meeplewall/db/testing` and `COMPOSE_STORAGE_OPTIONS` from `@meeplewall/storage/testing/compose`. CI starts the same compose services at the same addresses and sets none of them. A suite skips when its service is unreachable, except under `CI`, where it fails.
- **A suite that needs a real secret lives in the app that owns it.** A live test against an upstream sits in that app and runs only through an opt-in script, never in `pnpm test`, so an ordinary test run calls no upstream whatever the env file holds. The script's own Vitest config loads the variable from the app's `.env.local` with Vite's `loadEnv` (or the shell), and the suite skips when the secret is unset. `apps/sync-worker`'s `pnpm test:live` (`vitest.live.config.ts`, loading only the `BGG_` variables) runs its `*.e2e.test.ts` suites; its `vitest.config.ts` excludes them.
- **A dev script that needs config runs from the app that owns the setting**: a migration, a seed, a one-off fetch. Its package script loads that app's env file (`node --env-file-if-exists=.env.local`) and passes the values to the package as arguments. `apps/sync-worker` runs `migrate`, `seed` and `dev-fetch` this way, and the reusable part stays in the package as a function (`seedDatabase` from `@meeplewall/db/dev/seed`).
- **An agent that needs a secret asks for it in the app's `.env.local`**, never in a package's.

Biome's `noProcessEnv` holds this: the root `biome.jsonc` lifts it only for the apps' env modules, config files, scripts and tests, and for the two package test helpers that read `CI`.

## Server-only settings

A server-only secret (an API key, a database URL, an upstream base URL) never appears in a `NEXT_PUBLIC_` name, so it is `undefined` in client bundles, and nothing in a client component reads it.

Every server-only secret is also listed in the log redaction policy (`apps/web/config/redaction.ts`), so the log sink masks it. A new one is added there in the same change. See `.agents/skills/logging/SKILL.md`.

**A server-only setting is the single source for what it configures.** When server-side reads take their upstream endpoints from a server-only map, the resolver reads that map and nothing else. It does not fall back to a public default, and an id missing from the map throws. Client gating logic keys off the id, never off the URL.

**The map's keys are the project's own ids.** When an upstream names the same thing differently, map between the two explicitly.

## Build args reach deployed images in two places

Deployed builds get `NEXT_PUBLIC_*` values as Docker build args from the deploy workflow's matrix. An option missing from either the matrix or the Dockerfile's `ARG` list is silently unset in every deployed image, so a new var is added to both in the same change.

The value is inlined at build, so a changed repository variable reaches users only on that environment's next deploy.

For an option that takes a list (enabled instrumentations, console levels), parse it with `readList` against the allow-list the consuming package exports, so an unknown name fails the build. Say in `.env.example` what an unset value means.
