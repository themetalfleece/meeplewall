---
title: The round check, the branch check and the full run
tags: gate, review, round-check, fingerprint
---

## The round check, the branch check and the full run

The gate is the command list in the project's root `AGENTS.md`. It runs in three forms, and this file is the one place that defines them. Each check inside a task should take minutes, and a second run of an unchanged tree proves nothing the first did not.

### The round check

The gate's commands in their order, through turbo **with its cache on** (no `TURBO_FORCE`), with three limits:

- **Only the end-to-end specs the change reaches** (`pnpm test:e2e <spec files>`): those that open a changed route, page or component, and those that drive a flow through changed server code. Find them by searching the specs for the routes, components and endpoints in the diff. A change that renders anything never runs zero specs. Only one with nothing a browser renders or a flow reaches skips the step, and the report says so.
- **One browser project**, the repository's default: one engine, one width, the default colour scheme, with axe. The repository names it in its `testing` skill or root `AGENTS.md`, and the step passes it to the runner (for Playwright, `--project=<name>`). A change about a width or a colour scheme (a layout, a stylesheet, a breakpoint, a token) adds the project for it.
- **One database version**, the newest the project supports, through the switch its script takes.

The first round check of a loop covers the whole change. **After a fix it runs only what the fix affects**: the turbo tasks for each package touched since the last green check and every package that depends on it (`turbo run <task> --filter=...<package>`), the cheap root scripts that read the whole tree (the agent-docs check, the source-marker check), and the specs for what the fix renders. A fix to a shared config, the lockfile or a root script runs the whole round check.

Every command exits 0, or you fix the cause and rerun from the top. Nothing edits the tree while it runs (`.agents/skills/ci-workflows/SKILL.md`, on how an edit during a run poisons the cache).

### The branch check

What a sub-milestone (5a, 5b), a batch, and a task outside any milestone end with: the round check over the whole branch against its base, once. Three things are added when the branch calls for them, and only for the specs it reaches:

- the other widths and colour schemes, when it changes a layout, a stylesheet or a token
- every supported database version, when it changes the schema, a migration or SQL
- another engine, when it leans on something engines do differently

### The full run

Every gate command with `TURBO_FORCE=1`, every end-to-end spec in every project and engine, and the integration tests against every supported database version, from a fresh copy of the tree. It is one run, not three: `test:e2e:all` holds the specs of `test:e2e`, and a fresh copy proves the same tree, so neither is run beside it.

**It is rare. Run it only:**

- at the end of a whole numbered milestone, beside its merge review (`.agents/skills/agent-orchestration/SKILL.md`, "Running a milestone")
- before a release, when the tree has changed since the last one
- for work outside any milestone that upgrades the framework or the browser runner, or changes the suite's own setup. Say which it was
- when the user asks

The list is for sessions. CI has a schedule of its own (`.agents/skills/ci-workflows/SKILL.md`, "e2e workflows").

**A change every page shares** (the page frame, the global stylesheet, a token, an upgrade inside a milestone) is not a reason. Its branch check adds one spec of each kind of page (a list, a form, a detail page, sign-in), and the rest waits for the next full run.

**Never** for any other task, a batch or a part of a milestone, to confirm a fix, to retry a flake, or on `main` after a merge whose tree is the one already checked (`git diff --quiet <branch> main`). After a merge that joined other work, run the round check over what both sides touched.

**A failure does not repeat the run.** Let it finish, so one run shows every fault. Fix them together, then run the specs that failed and the specs the fixes reach. The passes still hold for everything the fixes did not touch. A test that failed for load alone is repeated by itself (`--repeat-each`). Only a fix to the suite's own setup earns a second run. A failure that is a real fault is a material finding of that review.

One sub-milestone started the whole gate six times for one merge, close to three hours, and one of the six found a fault in the product. A targeted check can miss a screen nobody thought the change reached: the full run finds it at the milestone's end, where the search is bounded by the milestone's tasks.

### The fingerprint

It names the exact tree a check ran on: the commit, the uncommitted diff, and every untracked file with its content. Run it in the worktree right after the green check a round starts from.

```bash
{ git rev-parse HEAD; git diff HEAD --binary; git ls-files -o --exclude-standard; git ls-files -o --exclude-standard -z | xargs -0 git hash-object --; } | git hash-object --stdin
```

Give its output and the run's results to the round's `reviewer` under a `Round check:` line. The reviewer cites that run when its own fingerprint matches, and runs the check itself on a clean read when none was given or it differs. Any edit changes the fingerprint, even a comment or a progress note, so write notes before the check or after the round. After an edit, rerun the check. Never describe which steps ran before the edit.
