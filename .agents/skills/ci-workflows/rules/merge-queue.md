---
title: Branch rules and the merge queue
tags: merge queue, required checks
---

## Branch rules and the merge queue

### Branch rules

**Branch rulesets are managed as infrastructure code**, not by hand in the repo settings. A direct `gh api` PUT lasts only until the next apply. Read the applied ruleset with `gh api repos/<owner>/<repo>/rulesets/<id>`.

**Required-check contexts are job `name:` values.** The required checks are the aggregate `CI` job and the dependency policy job. Renaming either needs the same rename in the ruleset, or the check never reports.

`strict_required_status_checks_policy` is off. The merge queue tests each PR on top of what lands before it, so requiring an up-to-date branch would only add reruns.

### Merge queue

The ruleset holds the `merge_queue` rule. Merge a PR with Merge when ready, or `gh pr merge --auto`. `merge_method` is `SQUASH` when the rules require linear history and the repo allows only squash merges.

- **Checks run on the PR and in the merge group, not on a push to the default branch**, because the queue fast-forwards the branch to the commit it tested. The deploy workflow still fires on that push; keep it off `merge_group`.
- **Any workflow with a required check needs the `merge_group` trigger**, or the entry stalls until the timeout evicts it.
- **`check_response_timeout_minutes` must stay above the slowest `CI` job.**
- **`cancel-in-progress` is scoped to `pull_request`**, because cancelling a merge-group run evicts the queued PR.
- **A merge group's cache is unreadable by any other run**, so Docker and toolchain steps skip their cache writes there. A repo has a 10 GB Actions cache limit and each write past it evicts something.
- **Only the scheduled and manual runs on the default branch write the Docker layer cache.** A PR's entries are readable only by later runs of the same PR, and a `mode=max` upload costs minutes on every PR leg. PRs read `cache-from` only.
- **Run `jdx/mise-action` before `pnpm install`**, when a job uses it. It hashes `**/mise.toml`-style globs over the whole checkout for its cache key, and with `node_modules` present that walk stalls the step for minutes.

What PRs restore from the default branch:

| Cache            | Written to the default branch by                                              |
| ---------------- | ----------------------------------------------------------------------------- |
| pnpm store       | the deploy workflow, through the setup action, on every push; the nightly run |
| Toolchain caches | the nightly run. A changed lockfile starts from the previous entry until then |
| Docker layers    | the nightly run                                                               |
