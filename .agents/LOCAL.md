# Local changes to the agents tree

Every change this project makes to `.agents/` gets an entry here in the same change. `node .agents/scripts/tree-status.mts --check` fails when a changed file is not named, or was edited after it was logged. After writing an entry, run the script with `--log`. Name each path exactly, in backticks. Remove an entry when its difference is gone. `agent-tree-sync` in `.agents/skills/` says how the entries are used.

One entry per difference from the upstream commit in `UPSTREAM.json`, rewritten on 2026-12-26 when the tree moved to 0.3.0.

Verdicts: **upstream** (holds for any project on this stack, send it back), **project-only** (names this product, its vendors or its decisions), **undecided** (say what would decide it), **sent** (now upstream, with the commit).

## Stricter git permissions, and a standing grant

- **Files:** `wrappers/claude/settings.json`, `skills/agent-git-policy/SKILL.md`, `skills/agent-orchestration/SKILL.md`
- **Change:** The settings keep every git and GitHub refusal that upstream 0.2.0 dropped, and the policy lists them. It also records the user's standing approval for the orchestrator to commit reviewed milestone slices, which reach `main` only through a pull request the user opens or asks for.
- **Why:** Loosening a permission is the user's decision.
- **Verdict:** project-only.

## Pruned what this project does not use

- **Files:** `skills/config-registry/SKILL.md`, `skills/feature-architecture/SKILL.md`, `skills/feature-flags/SKILL.md`, `skills/sdk-islands/SKILL.md`, `skills/static-assets/SKILL.md`, `scripts/dependency-policy.mts`, `scripts/dependency-policy.test.mts`, `scripts/e2e.sh`, `templates/AGENTS.md`, `templates/agents/`, `templates/github/CODEOWNERS`, `templates/github/workflows/dependency-policy.yml`, `templates/github/workflows/deploy-app.yml`, `templates/github/workflows/e2e.yml`, `templates/pnpm-workspace.yaml`, `templates/tsconfig.base.json`, `templates/tsconfig.scripts.json`, `templates/types/svg.d.ts`, `templates/vitest.config.mts`, `wrappers/cursor/BUGBOT.md`
- **Change:** Deleted. The project has no config registry, feature flags, provider islands or CDN, runs no browser in CI, and does not use Cursor's bot.
- **Why:** A skill for something absent only costs reading.
- **Verdict:** project-only.

## Sentry's request counts are switched off

- **Files:** `skills/vendor-sentry/SKILL.md`
- **Change:** The `Http` integration counts requests as sessions by default, and does so only with a release.
- **Why:** The count left the web server although no sessions are meant to, and made a test fail in CI alone.
- **Verdict:** project only.

## No pointers to the pruned skills

- **Files:** `skills/caching/SKILL.md`, `skills/agent-vendor-skills/SKILL.md`, `skills/performance/SKILL.md`, `skills/privacy/SKILL.md`, `skills/system-design/SKILL.md`, `skills/ui-marketing/SKILL.md`, `skills/typescript-style/rules/import-boundaries.md`, `skills/react-performance/rules/bundle-conditional.md`, `skills/react-performance/rules/bundle-defer-third-party.md`, `skills/react-performance/rules/bundle-dynamic-imports.md`
- **Change:** Sentences that sent the reader to a pruned skill lose the pointer, and keep the rule.
- **Why:** The validator fails on a skill that is not here.
- **Verdict:** project-only.

## Installed without the skills repository's own files

- **Files:** `agents.config.json`, `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `vitest.config.mts`
- **Change:** Not copied, since they configure the skills repository itself. The project's own are at its root.
- **Why:** The project has its own of each.
- **Verdict:** project-only.

## Script tests that need what an installed copy lacks

- **Files:** `scripts/tree-update.test.mts`, `scripts/turbo-affected.test.mts`
- **Change:** The version check is skipped without the tree's `package.json`, and the workflow questions are read from `ci.yml` alone.
- **Why:** Neither the `package.json` nor the deploy template is installed here, and both tests failed.
- **Verdict:** upstream: the tests should pass in an installed copy.

## The lint plugins and checks live in `lint/`

- **Files:** `biome/no-chained-nullish.grit`, `biome/no-conditional-spread.grit`, `biome/no-icon-color-prop.grit`, `biome/no-layout-props.grit`, `biome/no-switch.grit`, `biome/no-underscore-members.grit`, `biome/object-params.grit`, `biome/types-in-types-file.grit`, `scripts/check-source-markers.mts`, `scripts/check-source-markers.test.mts`, `skills/typescript-style/SKILL.md`, `skills/ui-primitives/rules/new-primitives.md`, `templates/biome.root.jsonc`, `templates/turbo.json`
- **Change:** The GritQL plugins and the marker check are in the root `lint/`, each plugin with a page and a tested flagged and allowed case. The skills and the templates name that place.
- **Why:** The project has plugins of its own, and one directory holds them all.
- **Verdict:** undecided: upstream if it wants tested plugins too.

## A short README, and the lock file's own entry

- **Files:** `README.md`, `skill-lock.json`
- **Change:** The README describes this copy and not how to install the tree. The lock adds `yagram`.
- **Why:** The install guide is upstream's.
- **Verdict:** project-only.

## Project skills

- **Files:** `skills/boardgamegeek/SKILL.md`, `skills/local-infra/SKILL.md`, `skills/planning-docs/SKILL.md`, `skills/pwa/SKILL.md`, `skills/renderer/SKILL.md`, `skills/system-map/SKILL.md`, `skills/vendor-cloudflare-turnstile/SKILL.md`, `skills/vendor-graphile-worker/SKILL.md`, `skills/vendor-sentry/SKILL.md`, `skills/vendor-umami/SKILL.md`, `skills/workspace-packages/SKILL.md`, `skills/yagram/SKILL.md`, `skills/yagram/diagrams.md`, `skills/yagram/look.md`, `skills/yagram/sources.md`, `skills/yagram/starting.md`
- **Change:** Written here, except `yagram`, which its package generates.
- **Why:** They cover this product and its vendors.
- **Verdict:** project-only.

## CI as this repository runs it

- **Files:** `skills/ci-workflows/SKILL.md`, `skills/ci-workflows/rules/affected-tasks.md`, `skills/ci-workflows/rules/security-checks.md`
- **Change:** Names the workflows that exist, `^build` in place of `transit` since packages export `dist`, the system map's checks, the second web build with Umami and Sentry on, the build's `env`, and the audit of a push with no base. The dependency policy is marked as not installed.
- **Why:** The skill must match the workflows.
- **Verdict:** project-only.

## The database package, env files and tests

- **Files:** `skills/database/SKILL.md`, `skills/env-config/SKILL.md`, `skills/testing/SKILL.md`
- **Change:** `packages/db`, its migrations, node-postgres's bound names, the early exceptions to "a migration only adds", and raising a data version for a new field. Database tests look for the compose service and read no variable. Env files per app, and the Turnstile test key's default. In `testing`, traps met with focus, `act`, hidden routes and aria snapshots, stand-ins offline, runs on a busy machine, and when each browser suite runs here.
- **Why:** Learned while building.
- **Verdict:** project-only, except the `testing` traps and drizzle-kit's exit 0 after a failed load: upstream.

## Reads, streams and packages

- **Files:** `skills/server-reads/SKILL.md`, `skills/shared-libraries/SKILL.md`, `skills/package-management/SKILL.md`, `skills/specs/SKILL.md`, `skills/writing-style/SKILL.md`
- **Change:** The status stream, the project's package catalogues in place of the template, and what the system map tells.
- **Why:** They name this project's parts.
- **Verdict:** project-only.

## Logging in the web app

- **Files:** `skills/logging/SKILL.md`
- **Change:** The two loggers, a refused storage write logged once per key, which 3D failures are logged, and where a failed query's values are dropped.
- **Why:** Learned while building.
- **Verdict:** project-only, except once per key: upstream.

## Next.js, React and search

- **Files:** `skills/nextjs/SKILL.md`, `skills/react-performance/SKILL.md`, `skills/react-performance/rules/rendering-no-inline-jsx-functions.md`, `skills/seo/SKILL.md`, `skills/accessibility/SKILL.md`
- **Change:** `TabTitle` and who announces a page, the crawler list extended for Googlebot and AI crawlers, the router after a history write, what the React Compiler skips here and costs, handlers from hooks, the sitemap's route handlers and the `BoardGame` data.
- **Why:** Learned while building. Upstream advises leaving `htmlLimitedBots` unset; this project names the crawlers it needs.
- **Verdict:** project-only, except the router and `error.tsx` facts in `nextjs`: upstream.

## Interface rules met in the box viewer

- **Files:** `skills/ui-emil/rules/motion-mechanics.md`, `skills/ui-emil/rules/steady-layout.md`, `skills/ui-primitives/SKILL.md`, `skills/agent-app-check/SKILL.md`
- **Change:** A pressed button keeps its press area, a room for wrapping items holds copies of them, a `rem` room sits outside a fixed-ratio box, the title card's container units, and a hidden browser pane that runs no animations.
- **Why:** Each was a bug here.
- **Verdict:** upstream, except the title card.

## Lessons of the 0.3.0 audit

- **Files:** `skills/database/SKILL.md`, `skills/ui-primitives/SKILL.md`
- **Change:** A test of two transactions waits for the lock through one shared helper, and runs a `skip locked` statement to its end instead. A hand-drawn control takes the button's press from one global class.
- **Why:** Four tests slept and could pass with no contention, and four controls gave no press.
- **Verdict:** upstream, except the names.

## What a key, a log line and a migration do here

- **Files:** `skills/nextjs/SKILL.md`, `skills/database/SKILL.md`, `skills/shared-libraries/SKILL.md`, `skills/pwa/SKILL.md`, `skills/logging/SKILL.md`, `skills/ui-primitives/SKILL.md`
- **Change:** A prefixed CSS line the build drops. The request error's line holds the route's shape and no address, a failed query is printed without its values, a migration's wait for a table is bounded, and what `TextInput` and the install prompt now do.
- **Why:** The fixes that followed the audit.
- **Verdict:** project-only, except masking what Next prints and the prefixed line: upstream.

## Lists past the bind limit, and an insert that meets a finished row

- **Files:** `skills/database/SKILL.md`
- **Change:** An unbounded list is inserted in chunks and its ids passed as one array. An insert that does nothing on a conflict is tried again when the read after it finds no row, with the way to test it. A large repeated write leaves unchanged rows out before its statement is built.
- **Why:** A large collection failed every sync, and a refresh failed as a sync ended.
- **Verdict:** upstream, except the helper's name.

## Process notes stay out of the repository

- **Files:** `skills/specs/SKILL.md`, `README.md`
- **Change:** `docs/agents/` is ignored by git, so decision records, plans and progress files stay on the machine that wrote them. A spec's decision line states the decision alone.
- **Why:** The repository is public, and a reader needs what was decided, not how.
- **Verdict:** undecided: upstream if other public projects want the same.

## A sync waits 30 minutes for a collection BGG is building

- **Files:** `skills/boardgamegeek/SKILL.md`, `skills/vendor-graphile-worker/SKILL.md`
- **Change:** The 202 rule gives the new limit and the growing wait, and says both halves are asked for from the start.
- **Why:** A large collection was not ready within two minutes, partly because BGG heard of the expansions only once the base games were built.
- **Verdict:** project only.

## The search field's icon and clear button

- **Files:** `skills/shared-libraries/SKILL.md`
- **Change:** The `TextInput` entry names its `icon` and `onClear` props.
- **Why:** The collection's search gained them.
- **Verdict:** project only.

## A bot check shows beside what asked for it

- **Files:** `skills/vendor-cloudflare-turnstile/SKILL.md`
- **Change:** Where a challenge shows, how a component offers a place for one, and the fixed size of Cloudflare's box.
- **Why:** A challenge at the page's end scrolled the visitor away from the button they pressed.
- **Verdict:** project only.

## Box sizes typed in millimetres

- **Files:** `skills/boardgamegeek/SKILL.md`
- **Change:** How a version's dimensions are read as inches, centimetres or millimetres.
- **Why:** Sizes typed in millimetres were stored ten times too large.
- **Verdict:** project only.

## Long lists, shared links and one close button

- **Files:** `skills/performance/SKILL.md`, `skills/renderer/SKILL.md`, `skills/shared-libraries/SKILL.md`, `skills/ui-primitives/SKILL.md`
- **Change:** What makes a list of thousands slow to lay out, when the 3D wall starts and which entries have a slot, the external link and close button in the catalogue, `em` for an icon that ends a run of text, and a spine's widest size.
- **Why:** A large collection held a phone up for seconds on each tap.
- **Verdict:** undecided. The long list rules hold for any project; the rest names this one.

## What the page is held still by

- **Files:** `skills/renderer/SKILL.md`
- **Change:** Why the wall's canvas carries `overflow-anchor: none`.
- **Why:** The column hopped about 30 px as it was scrolled up in 3D.
- **Verdict:** project only.

## Black corners on a scrolling sheet

- **Files:** `skills/ui-primitives/SKILL.md`
- **Change:** A rounded, scrolling box with a canvas in it gets a transparent border, and how to see the fault.
- **Why:** The phone sheet's corners were black on a real GPU only, which no check here shows.
- **Verdict:** upstream. It holds for any project with a canvas in a sheet.

## An empty page never scrolls to its top

- **Files:** `skills/nextjs/SKILL.md`
- **Change:** A route whose layout draws everything needs an element of its page's own at the top.
- **Why:** A collection opened as far down as the page its link was on.
- **Verdict:** upstream. It holds for any App Router project.

## The first tap on a field on Android

- **Files:** `skills/performance/SKILL.md`
- **Change:** Focusing a field there styles the focusable elements after it, up to a submit button.
- **Why:** The first tap on the search field waited for games not yet drawn, which no desktop trace shows.
- **Verdict:** upstream. It holds for any long list after a field.
