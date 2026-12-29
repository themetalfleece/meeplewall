---
name: ci-workflows
description: >-
  How turbo, the repo scripts, the git hooks, the GitHub workflows and the branch
  rules fit together. Read before writing or editing any script, changing a
  workflow, renaming a CI job, adding a turbo task, touching the git hooks, or
  changing anything about required checks and the merge queue. Explains why
  scripts are .mts, why checks depend on `^build`, why one aggregate `CI`
  job is the required check, and how turbo decides what a PR runs. Also before
  touching the security audit, a deploy workflow or
  the app's Dockerfile.
upstream: vercel/turborepo
---

# Tooling and workflows

Project values used below (the package scope `@scope`, the app's package name, the gate commands, the environment names) come from the project's root `AGENTS.md`. `@scope/web` in `apps/web` stands for the deployable Next.js app.

Meeplewall has the workflows in `.github/workflows/` alone: `ci.yml` runs on a PR, on a push to `main` and by hand. What this skill says of a merge queue, a nightly run, a deploy workflow, an e2e workflow or a build per environment holds from the day one is added.

## Rule files

Read the one that matches the change:

- `affected-tasks` - how turbo picks what a PR runs, what selects a task, the detector script. Before changing inputs, `globalDependencies` or a job's condition
- `deploys-and-image` - the deploy workflows, the credentials rule, the Dockerfile and the builds a PR runs
- `security-checks` - what each check blocks, and what needs an admin
- `merge-queue` - the required checks and how the queue runs them

## Turbo orchestrates workspace tasks

`pnpm lint`, `pnpm typecheck` and `pnpm test` route through `turbo run` (`turbo.json`). `pnpm <script>` stays the entrypoint; turbo is the engine underneath, not a CLI to invoke directly.

Single-package and long-running or mutating tasks (`dev`, `build`, `format`, `start`) stay on plain pnpm.

The repo root is not a workspace package, so turbo cannot reach the tooling in `scripts/` or the shared tooling that ships in `.agents/scripts/`. `pnpm test` therefore runs `turbo run test` and then `pnpm test:scripts`, and `pnpm typecheck` runs `turbo run typecheck` and then `pnpm typecheck:scripts`. Those two root steps cover both directories through a root `vitest.scripts.config.mts` and a `tsconfig.scripts.json`.

**The shared tooling runs in place.** The validator, the link script, the affected detector and the security audit live in `.agents/scripts/`, and the git hooks in `.agents/githooks/`. Never copy them to the repo root: a copy stops following the agents tree when it is updated. The project's own scripts go in `scripts/`.

### This is not the Turborepo you know

Turborepo's configuration, task behaviour and CLI change between versions and may differ from your training data. **Before changing `turbo.json` or a turbo command, read `node_modules/turbo/docs/README.md`**, then the page it points you to. Those docs ship with the installed package, so they match its version and need no network.

`turbo.json` sets `agentGuidance: false`. From 2.11, turbo otherwise appends this same guidance to the root `AGENTS.md` whenever it detects an AI agent, which breaks that file's size budget and leaves a change in every worktree.

## Scripts are `.mts`, run directly by Node

**Every script and every config file is TypeScript.** Script logic goes in a `.mts` file, and a tool's config is `<tool>.config.mts` or `.ts`: never `.js`, `.mjs` or `.cjs`, which get no types and so fail in CI on what an editor would have caught, and never inline bash in a workflow. A workflow step passes arguments and the logic lives in a file. A tool whose config is data and not code, such as Biome's `biome.jsonc` or turbo's `turbo.json`, stays in its own format. The only JavaScript left in a repository is what a tool generates or what a third party requires by exact file name with no TypeScript form, and that file says so in its first comment.

Convert an existing `.js` or `.mjs` file the first time you touch it for more than a one-line fix.

Node runs `.mts` by stripping the types, with no build step and no loader flag. Two consequences follow:

- **Types must be erasable.** Annotations, interfaces, type aliases and `as` are fine. Enums, namespaces and parameter properties are not, because they emit runtime code that stripping cannot produce.
- **Import specifiers carry the real extension:** `import { checkAgentsFile } from "./validate-agent-docs.mts"`. Node's ESM resolver does not guess extensions. `tsconfig.scripts.json` sets `allowImportingTsExtensions` so the compiler accepts it.

Where a script lives decides how it is checked:

| Location                                        | Typechecked by                                        | Tested by                                             |
| ----------------------------------------------- | ----------------------------------------------------- | ----------------------------------------------------- |
| `apps/web/scripts/`                             | that app's `tsc`                                      | that app's vitest                                     |
| `scripts/` at the repo root, `.agents/scripts/` | `pnpm typecheck:scripts`, via `tsconfig.scripts.json` | `pnpm test:scripts`, via the root `vitest.scripts.config.mts` |

**Separate the logic from the run, in one file.** A script with real logic keeps its pure functions and its filesystem layer in the same `.mts`, exports the pure ones, and gates the run behind `if (import.meta.main) main();`. Running the file does the work; importing it executes nothing and hands you the functions, so a co-located `.test.mts` covers the logic without a filesystem or a fixture tree.

The shape is: exported rules that take plain data and return error strings, then the reads that feed them, then the guarded entry point. A separate pure module would add a second file and nothing else.

A script may stay shell when it is a wrapper around a process (a retry loop, a hook) rather than logic.

### Checks depend on `^build`, which is what makes caching safe

`typecheck` and `test` each depend on `^build`: a package exports its `dist`, so what it depends on is built before a check reads it, and a change in a dependency's source busts the consumer's cached check. `build`'s inputs leave out tests, vitest config and Markdown, since a consumer imports none of them. A new check task gets the same `dependsOn`.

The pattern needs an acyclic workspace graph, so the base package must never depend on a package that depends on it. A type that would create the cycle lives in the dependent package instead.

**Turbo hashes a task's inputs before the task runs, then caches its result under that hash.** A source edited during the run is checked or compiled in and stored under the hash of the sources before the edit, and every later run with those sources restores it as "cached". Turbo shares the local cache across git worktrees, so one agent editing while another runs a check poisons the entry for all of them. So the full run uses `TURBO_FORCE=1`, and the round check and the branch check run with the cache on, which is sound only while nothing edits the tree during the run. When each one runs, and what it covers, is in `.agents/skills/agent-review-loop/SKILL.md`.

**A cache hit deletes nothing.** Turbo writes the entry's files and leaves whatever else an earlier build put in the output directory, so a script that lists or ships a build's output clears it first or checks it against the build's own manifest.

Without a remote cache, CI starts cold every run. On a PR the saving comes from `--affected` instead (`affected-tasks`).

A codegen task is cached too, because it has well-defined `inputs` and `outputs`. `globalDependencies` hold what every task reads (`affected-tasks`). `pnpm-workspace.yaml` is one because the catalogs live there, so a version change has to bust the cache even though no manifest moved.

### Codegen is a turbo task, not a `pre*` hook

`typecheck` and `test` depend on the generating package's task by name: `"dependsOn": ["^build", "@scope/<package>#codegen"]`.

Do not reintroduce `pretypecheck` / `pretest` / `prelint` codegen hooks for these. The install-time `postinstall` and the `predev` / `prebuild` / `pretest:watch` / `pretest:e2e` hooks stay, because those entrypoints do not run through turbo.

## Git hooks

The root `prepare` script points git at the hooks directory (`git config core.hooksPath <dir>`), so `pnpm install` enables them.

`pre-commit` formats the staged files and sorts their imports and JSON keys with Biome, the same pass `pnpm format` runs, with no `lint-staged` dependency. It skips partially staged files (staged and also changed in the working tree), because re-adding one would stage hunks the author left out on purpose, such as a line holding a secret. It formats the fully staged files and re-stages only the ones that changed. Formatting of a skipped file is still checked on push and in CI. The pre-push checks (`format:check`, `lint`, `typecheck`, `validate`) run on `pre-push`.

Keep the pre-push checks, lint included, out of `pre-commit`, so the hook stays fast. They run once per push instead of once per commit, and turbo's cache makes a push with no relevant change near instant.

## The client-JS budget

A bundle-size script in the app enforces a first-load budget on the built client output.

In CI the build job runs it on artifacts exported through an export-only Docker stage.

**The budget guards the code splitting of heavy SDKs**. A static import that trips the budget is a regression to fix, not a reason to raise the budget.

**An SDK downloaded only when a user opts into one feature gets a named allowance** carrying its measured size, rather than being absorbed into the headroom. The allowance goes when the feature does.

**The same script scans the chunks the prerendered landing page references for SDK strings** (the HTML under `.next/server/app/`), because a budget misses lazy code moved onto the first-load path with no new bytes. That page is why the export stage copies one file out of `.next/server`.

## Workflows split by area

`ci.yml` is the one entry point for PR and merge-queue checks. It calls a reusable workflow per area, and its `CI` job is a required check:

| Workflow        | Holds                                                                                                                                        | Runs on a PR                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| `ci-repo.yml`   | `lint`, the agent-docs validation, the spec proof check (`validate:proofs`), the system map check (`validate:map`) and its build, on a PR what it changes in the map (the run's summary and an artifact, which fail nothing), `typecheck:scripts`, `test:scripts`, the security audit | always                                                                    |
| `ci-app.yml`    | `lint`, `typecheck` and `test` over every package, the app's config validation, the Docker builds, a web build with every optional service on | turbo selects a `lint`, `typecheck` or `test` task, or `@scope/web#build` |
| `ci-<area>.yml` | checks with their own toolchain (another language's tests, say)                                                                              | turbo selects that area's tasks                                           |

**`ci-app.yml` builds the web app twice.** The Docker build has page views and error reports off, and `build-measured` builds it again with placeholder Umami and Sentry values, so a route that prerenders only with them off fails on the PR and not in the deploy image. A new optional `NEXT_PUBLIC_*` service gets a placeholder there in the same change.

**Deploy and CI run `pnpm validate:agents`, `pnpm validate:proofs` and `pnpm validate:map`, never `pnpm validate`.** A project's `validate` also runs `agents:status`, which holds the fork's own bookkeeping to account. A deploy should not wait on that. The local gate and the pre-push hook run the whole of `validate`.

**`map-due.yml` runs `pnpm map:due` each Monday** and fails when the system map was last read against the code over a month ago and something changed since. No PR waits for it. It needs the whole git history.

**`system-map.yml` publishes `docs/system-map` to GitHub Pages** on a push to `main` that touches the page or what it is built from, which its `paths` filter lists: `apps/` and `packages/` too, since the page reads its names and links from the code. `docs/system-map/turbo.json` names those files and the specs as inputs, so turbo rebuilds and retests the map when they change. It holds no check, so the filter leaves none pending. Its deploy job alone may write Pages, and installs nothing. It fails until the repository's settings have GitHub Actions as the source of Pages.

**The agent-docs validation also checks the package catalogues**, so a new export with no catalogue line fails `validate:agents`. The format and the settings are in `.agents/skills/shared-libraries/SKILL.md`, "Catalogue format".

A new app or area gets its own `ci-<area>.yml` with `on: workflow_call`, one calling job in `ci.yml` gated on its own detection step, an entry in `CI`'s `needs`, and a line in `globalDependencies`. A check that belongs to no app goes in `ci-repo.yml`, so a change that skips every app still runs it.

Rules that hold for every workflow:

- **`CI` is the only required check from `ci.yml`.** It runs with `if: always()` and fails when a job it needs failed or was cancelled, or when the detection job did not succeed. A skipped area passes. Called jobs report as `<caller job name> / <job name>`, and those names are free to change.
- **No `paths` filter and no `branches` filter on a workflow with a required check.** A skipped workflow leaves its check pending, and stacked PRs target their parent branch. Skip at the job level instead: a job skipped by `if` reports Success.
- **Called workflows declare no `concurrency`** and inherit no workflow-level `env`. Inside one, `github.workflow` is the caller's name, so the same group would make the run wait on its own caller.
- **Every job sets `timeout-minutes`**, a few times its normal run time. The default is 6 hours, and a hung job holds its merge-queue entry until the queue's check timeout.
- **Every checkout sets `persist-credentials: false`**, and every workflow sets `permissions: contents: read` at the top. A job that needs more widens it for itself.
- **Never pipe a gate command** (`pnpm test | tail`), in a workflow or by hand: without `pipefail` the exit code is the last command's, so a red run reads as green. Write the output to a file and read that.
- **Workflow comments carry only what a reader would get wrong from the YAML alone.** The reasoning lives in this skill, so change both together.

### Shared setup

The jobs that install the workspace share a local composite action (`.github/actions/setup-pnpm`). It is a local action, so it runs only after `actions/checkout`.

It has three steps and nothing else: `pnpm/action-setup`, which installs the `packageManager` version of pnpm (Node 25 and later ship no Corepack, and setup-node's pnpm cache needs pnpm first), `actions/setup-node` with `node-version-file: .nvmrc` and `cache: pnpm`, then `pnpm install --frozen-lockfile`. Every job that installs calls it instead of repeating them, so the Node source, the cache key and the install flags change in one place. A job that only needs Node, with no install, calls `setup-node` directly, after `pnpm/action-setup` when its script calls pnpm. A Dockerfile on a Node image without Corepack installs pnpm with `npm install --global pnpm@<the packageManager version>`.

## e2e suites

`.agents/skills/testing/SKILL.md` says what each suite holds. **No workflow runs a browser or a live suite here:** all three run by hand, so a green CI says nothing about them.

- **`pnpm test:e2e`**, Chromium: the specs a change reaches, after the build.
- **`pnpm test:e2e:all`** adds the Firefox specs: the whole run at the end of a milestone and before a release (`agent-review-loop`).
- **`pnpm test:live`** reads BoardGameGeek: on purpose only, within its rate limit (`boardgamegeek`).

## Commands

The root `AGENTS.md` lists the project's own. A typical set:

```bash
pnpm dev               # Dev server for the app
pnpm build             # Production build of the app
pnpm start             # Production server
pnpm lint              # biome check --error-on-warnings over the repo, then the checks in lint/
pnpm format            # biome check --write: format, safe lint fixes, imports, JSON keys
pnpm format:check      # biome check --linter-enabled=false: the same, checked
pnpm typecheck         # tsc --noEmit across the workspace (after next typegen in the app), then the root scripts
pnpm typecheck:scripts # Root-only: the tooling under scripts/ and .agents/scripts/
pnpm test              # All unit tests, workspaces then root scripts
pnpm test:scripts      # Root-only: the tooling tests under scripts/ and .agents/scripts/
pnpm test:watch        # App tests in watch mode
pnpm test:e2e          # Browser suite, Chromium, hermetic
pnpm test:e2e:all      # Browser suite in every supported engine
pnpm test:live         # Suites that read live upstreams, opt-in
pnpm validate          # Config and agent-docs validation
```
