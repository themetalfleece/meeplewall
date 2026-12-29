---
title: What a PR runs
tags: turbo, affected, detector
---

## What a PR runs

### Turbo decides what runs

**Only a PR skips work.** What each event runs:

| Event           | Runs                                                                             | Security gate compares with           |
| --------------- | -------------------------------------------------------------------------------- | ------------------------------------- |
| PR              | what turbo selects between `HEAD^1`, the base tip of the PR merge commit, and it | `HEAD^1`                              |
| Merge group     | everything, the whole Chromium browser suite included                            | `merge_group.base_sha`, the old trunk |
| Nightly, manual | everything, but no browser suite in the nightly                                  | nothing: the gate skips               |

On a PR, `ci.yml`'s detection job asks `.agents/scripts/turbo-affected.mts` one question per area, one step and one output each:

| Output       | Question                              | Gates                                   |
| ------------ | ------------------------------------- | --------------------------------------- |
| `app-build`  | `--package @scope/web build`          | the Docker builds and the browser specs |
| `app-checks` | `lint typecheck test`, in any package | `ci-app.yml`                            |
| `<area>`     | `--package <name> <its tasks>`        | `ci-<area>.yml`                         |

`ci-app.yml` then runs `turbo run lint typecheck --affected` and `turbo run test --affected` against `HEAD^1`. On every other event the steps are skipped, each output falls back to `true`, and `affected-only` is `false`, so every job runs every package. Call turbo directly in `ci-app.yml` rather than through `pnpm typecheck` or `pnpm test`, which append the root-scripts step that lives in `ci-repo.yml`.

**The merge queue is the safety net.** A task whose `inputs` miss a file can pass a PR without running, but the merge group runs everything, so the miss fails there and never reaches the default branch. When a merge group fails on something its PR passed, fix the task's `inputs`, not only the code. A nightly run on the default branch writes the caches PRs restore and catches rot from outside the repo; a failure posts to a notification webhook.

### What selects a task

`futureFlags.affectedUsingTaskInputs` in `turbo.json` makes turbo select a task only when a changed file matches its `inputs`, or when a task it depends on is selected, rather than whenever any file in its package changes.

- **A package's own files** select its `lint`, `typecheck` and `test`, and through `^build` those of every package that imports it, and `@scope/web#build`. A test-only change selects that package's checks alone.
- **The build's `env`** in `turbo.json` names every variable that changes the build's output beyond the `NEXT_PUBLIC_*` turbo infers for Next: `SITE_URL`, the deployment id's `GIT_COMMIT_SHA` and `NEXT_DEPLOYMENT_ID`, and Sentry's source map upload, `SENTRY_ORG`, `SENTRY_PROJECT` and `SENTRY_AUTH_TOKEN`. A new one goes there in the same change, or a build with another value is replayed from the cache of the last.
- **A shared test-setup directory at the root** selects every check, as an input of each (`"$TURBO_ROOT$/test-setup/**"`).
- **A task with its own toolchain** takes only its sources as `inputs` in a package-level `turbo.json` and has no `dependsOn`, so a UI package change does not run it.
- **The app build** (`apps/web/turbo.json`) adds `.dockerignore` and the deploy workflow.
- **`globalDependencies`** select every task: `pnpm-workspace.yaml`, the root `package.json`, `.npmrc`, `.nvmrc`, the shared root configs, and the CI files (`ci.yml`, `ci-app.yml`, each `ci-<area>.yml`, the setup action, the detector script). Add a CI file that gates or runs a task there. A change to one on the default branch also redeploys the app unchanged.
- **The lockfile is the exception.** turbo takes `pnpm-lock.yaml` out of the global match and diffs it per package, so a lockfile change selects only the packages whose resolved dependencies changed (reason `LockfileChanged`), and every package when the root importer changed. The app redeploys when its own dependencies moved, which is when the pruned image changes. In practice a Renovate PR also rewrites `pnpm-workspace.yaml`, so it selects everything anyway. `turbo query 'query { affectedPackages(base: "<a>", head: "<b>") { items { name reason { __typename } } } }'` shows the reason per package.
- **Anything else** (Markdown outside a package, `ci-repo.yml`, `renovate.jsonc`) selects nothing.

Turbo counts uncommitted changes, so a local run with a dirty tree is no evidence of what CI will select. To see what a change selects, commit it in a scratch repository (`git init` in a copy of the tree, outside this repo) and run `turbo query affected --tasks <tasks> --base HEAD^1 --head HEAD` there.

### The detector

`.agents/scripts/turbo-affected.mts --base <ref> --head <ref> [--package <name>] <task>...` writes `affected=true` or `affected=false` to the step output. It runs after the setup action, so it uses the locked turbo.

- It uses turbo's built-in `affectedTasks` query, the same selection `turbo run --affected` makes.
- It counts only tasks that have a script. Turbo also lists the tasks an affected one depends on, such as `^build`'s, and a requested name in packages without that script, both with a `null` command.
- It throws on a turbo error, such as a base commit the checkout does not hold. So in `ci.yml` a broken detection fails `CI`, and in a deploy workflow the output falls back to building.
- Its test checks that each question a workflow asks names a real script, so renaming a task or package fails `pnpm test`. The test reads the questions from the workflow files, so a new detection step is covered without a test edit. Keep each call on one line, with the package and task names as plain words.

Do not go back to `turbo run --affected --dry=json`: its report can pass Node's 1 MB default `maxBuffer`, which kills the child without a useful error. Pass `maxBuffer` to any `spawnSync` or `execFileSync` that reads a lockfile or a large report.
