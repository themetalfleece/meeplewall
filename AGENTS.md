# Meeplewall

Meeplewall: board game collections from BoardGameGeek, rendered as 3D boxes, at meeplewall.com. Prose says Meeplewall; identifiers, package names and slugs say `meeplewall`. A pnpm workspaces monorepo, scope `@meeplewall`: `apps/web` (Next.js 16 App Router, standalone output), `apps/sync-worker`, `apps/image-processor` and `packages/*`. TypeScript, React 19, three.js, Postgres with Drizzle, S3-compatible storage. `packages/config` holds the shared TypeScript base; the root `biome.jsonc` lints and formats everything.

This file is the rule set and index, loaded on every task. Long-form rules live in `.agents/skills/<name>/SKILL.md`: read one **only when you touch its area**, and before you edit. A workspace with rules of its own has a nested `AGENTS.md`.

## Ask first

**Never build from a request alone.** Follow `.agents/skills/agent-task-workflow/`: read the code and `docs/specs/`, ask the user every open decision (`.agents/skills/agent-intake/`), and edit nothing until they have seen the record. Specs and tests are the source of truth.

## Read before you touch

- Any TypeScript: `.agents/skills/typescript-style/`
- File layout, folders in `lib` and packages: `.agents/skills/component-structure/`
- Domain entities: `.agents/skills/data-modeling/`
- Anything Next.js: `.agents/skills/nextjs/`
- An unfamiliar API: `.agents/skills/find-docs/`
- Speed, rendering: `.agents/skills/performance/`, `.agents/skills/react-performance/`
- three.js, the box renderer, package shapes: `.agents/skills/renderer/`

- BoardGameGeek, its token, rate limit, box sizes: `.agents/skills/boardgamegeek/`
- Jobs, schedules, graphile-worker: `.agents/skills/vendor-graphile-worker/`
- Turnstile, the bot check, the client IP: `.agents/skills/vendor-cloudflare-turnstile/`
- Sentry, error reports, their scrub: `.agents/skills/vendor-sentry/`
- Umami, page views, the tracker: `.agents/skills/vendor-umami/`
- Game data, covers, textures, design docs: `.agents/skills/planning-docs/`
- Comments, docs, prose: `.agents/skills/writing-style/`
- Tests: `.agents/skills/testing/`
- A workspace package, its config: `.agents/skills/workspace-packages/`

- CI, turbo, hooks, scripts: `.agents/skills/ci-workflows/`
- Dependencies, Renovate: `.agents/skills/package-management/`
- Postgres, minio, compose, Dockerfiles: `.agents/skills/local-infra/`
- Analytics: `.agents/skills/analytics/`
- Logging, alerts: `.agents/skills/logging/`

- Service worker, manifest, offline: `.agents/skills/pwa/`
- Environment variables: `.agents/skills/env-config/`
- Database, queries, migrations: `.agents/skills/database/`
- Caches: `.agents/skills/caching/`
- UI primitives, styling: `.agents/skills/ui-primitives/`
- A new helper or hook: `.agents/skills/shared-libraries/`
- A third-party service: `.agents/skills/agent-vendor-skills/`
- Reads from BGG or Postgres, API routes: `.agents/skills/server-reads/`
- Routes, personal data: `.agents/skills/security/`, `.agents/skills/privacy/`
- Strings, formats: `.agents/skills/i18n/`
- Public routes, metadata: `.agents/skills/seo/`
- Interactive elements: `.agents/skills/accessibility/`
- Specified behaviour: `.agents/skills/specs/`
- UI: `.agents/skills/ui-design/`, `.agents/skills/ui-emil/`, `.agents/skills/ui-marketing/`, `.agents/skills/ui-review/` (the look itself: `docs/brand.md`)
- `docs/system-map/`, a failing `validate:map`, the map's monthly review: `.agents/skills/yagram/`, `.agents/skills/system-map/`
- A bug, a failing test: `.agents/skills/debugging/`
- A new store or service: `.agents/skills/system-design/`

Agent workflow: `.agents/skills/agent-project-setup/`, `.agents/skills/agent-intake/`, `.agents/skills/agent-orchestration/`, `.agents/skills/agent-task-workflow/`, `.agents/skills/agent-app-check/`, `.agents/skills/agent-code-review/`, `.agents/skills/agent-review-loop/`, `.agents/skills/agent-review-lenses/`, `.agents/skills/agent-git-policy/`, `.agents/skills/agent-issue-tracker-sync/`, `.agents/skills/agent-skill-maintenance/`, `.agents/skills/agent-tree-sync/`.

## Rules that always apply

These hold everywhere and are checkable from a diff.

- **No em dashes anywhere**: prose, comments, docs, strings, identifiers. Use a comma, a colon, parentheses or a second sentence.
- **Always `pnpm`, never `npm` or `yarn`.** The version is pinned by `packageManager` in the root `package.json`.
- **No `any` and no `as` casts.** Both are lint errors. Parse external data (BGG, files, rows, `JSON.parse`) with a schema at the boundary and use its inferred type.
- **Every workspace extends the shared config**: `tsconfig.json` extends `@meeplewall/config/tsconfig.base.json`. Biome's root `biome.jsonc` is the only lint and format config; no package has one.
- **Read `process.env` only in an app's env module** (`apps/web/src/lib/config/env.ts` and its peers). Packages take config as arguments.
- **Only XMLAPI2 is licensed BGG access, and only the workers call BGG.** `apps/web` never does.
- **Every public page carries the Powered by BGG credit** (`SiteFooter`).
- **Font sizes are in `rem`, every other length in `px`.** This replaces `ui-primitives`' `pt`, so text follows the reader's browser default.
- **Pin every container image to an exact tag.** Never `:latest` or another floating tag.
- **Never use nested ternaries.** Extract a function with `if`/`return`.
- **Never use `switch`.** One `if` per member in source order, then a `never` tail.
- **No parent-relative imports two or more levels up.** Use `@/...` inside an app and `@meeplewall/<package>` across packages.
- **No conditional object spread.** Set the field to `undefined`.
- **No inline functions in JSX.** `onChange={handleChange}`.
- **No chained `??` for multi-step selection.** Name each candidate and return it behind an early `if`.
- **Use full variable names**, callback parameters too. No underscore-prefixed private fields.
- **Use object params for ambiguous signatures.** Two parameters of the same type, or any boolean, means one options object.
- **Keep comments to what and why.** No history, no restating the code. Add TSDoc to exported functions.
- **Never put issue IDs in the repo,** and never leave a work marker: `pnpm lint` runs the source-marker check.
- **Pin a new dependency to its latest stable release.**
- **Docs follow the code.** Renaming, removing or re-scoping something updates every doc naming it in that change. Grep the old name.

## Write down what you learn

**Anything you learn that is not already written here goes back into these files, in the same change that taught you it.** Put it in the skill or nested `AGENTS.md` that owns the area, and log every edit under `.agents/` in `.agents/LOCAL.md`. Put it here only if it holds everywhere **and** a reviewer could catch it from a diff with no context. `pnpm validate` enforces this file's budget.

Adding or changing a skill: `.agents/README.md`.

## Before you finish

Never stage, commit or push unless the user asks, except that the orchestrator commits reviewed milestone slices on the milestone branch (`agent-git-policy`); commits and pull requests carry no AI attribution. These must pass, in this order, as CI runs them:

```bash
pnpm format         # biome check --write: format, safe fixes, import order
pnpm lint           # biome check over the repo, then the checks in lint/
pnpm typecheck      # turbo builds the packages each check reads, then the root scripts
pnpm test           # every workspace through turbo, then the agent tree's scripts
SITE_URL=https://ci.invalid pnpm build
pnpm validate       # agent docs, change log, spec proofs, system map
```

The database suites need `docker compose up -d --wait postgres minio && docker compose run --rm minio-init` (Postgres 19). In a review loop these run as the round check (`agent-review-loop`). After a change to what a browser renders, also run the browser specs it reaches, after the build: `pnpm --filter @meeplewall/web exec playwright test <spec files>` (Chromium). `pnpm agents:link` repairs the symlinks.
