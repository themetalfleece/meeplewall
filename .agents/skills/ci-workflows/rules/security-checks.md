---
title: The security audit and the dependency policy
tags: security, dependencies, CODEOWNERS
---

## The security audit and the dependency policy

### The security audit blocks only what a change adds

The security audit job in `ci-repo.yml` runs `node .agents/scripts/security-audit.mts --base <base>` on every PR and merge group and fails when the change **adds** a `critical` or `high` advisory to production dependencies, or when a dependency change could not be audited.

- **Added means not in the base.** It audits the base's `package.json`, `pnpm-lock.yaml`, `pnpm-workspace.yaml` and `.npmrc`, copied out of git into a temporary directory, then the head, and compares by advisory and package. A newly disclosed advisory is on both sides, so it never holds up an unrelated hotfix.
- **No dependency change, no audit.** Without a change to `pnpm-lock.yaml` or `pnpm-workspace.yaml` it passes without calling the advisory API.
- **No base, all of it.** The first push of a branch, or a forced one, names a commit git does not have. The audit then fails on any critical or high advisory, as the scheduled one does.
- **The escape hatch is `auditConfig.ignoreGhsas`** in `pnpm-workspace.yaml`, with the reason. The dependency policy check makes an admin approve it.

A separate scheduled workflow runs the same script without `--base`, weekly and on demand. The base is then empty, so it fails on **any** critical or high advisory. It is not required; a red run is the reminder to clear one.

Derive verdicts from the `advisories` map of `pnpm audit --prod --json`. The `metadata.vulnerabilities` counts include ignored advisories, and the exit status is 1 for a registry failure as well as a finding. Never pass `--ignore-registry-errors`: it turns an advisory API outage into a clean run. Unmet peers and moderate or low advisories are reported and never fail a run.

The Renovate policy it sits alongside is in `.agents/skills/package-management/SKILL.md`.

### The dependency policy gates guardrails, not dependencies

**Not installed in this project**: neither the workflow nor its script is here. This section holds from the day they are added, from the upstream tree's template.

A dependency policy workflow is the second required check. Any engineer may add or bump a dependency, which touches a manifest, the lockfile and a catalog, so CODEOWNERS gives every `package.json`, `pnpm-lock.yaml` and `pnpm-workspace.yaml` to the engineers. The guardrails inside those files still need an admin, through this check, because CODEOWNERS works per file and cannot carve keys out of one. The other scripts in a `package.json` are then not admin-owned, which is why a job with deploy credentials never runs one (`deploys-and-image`). The agents tree, the hooks, the patches, `.npmrc`, `.nvmrc`, the workflows and the Dockerfiles stay with the admins.

Its script diffs the PR merge commit against its first parent and fails on:

- an added or changed install-time lifecycle script in any `package.json`, since a workspace package's own scripts run on every `pnpm install`;
- a changed `packageManager`, `devEngines` or `pnpm` field in any `package.json`;
- a changed pnpm setting other than `catalog` and `catalogs`, from `pnpm-workspace.yaml` or `.npmrc`;
- a new lockfile entry that is not a registry package pinned by integrity alone;
- a changed pnpm hook file (`.pnpmfile.js`, `.cjs` or `.mjs`), or a file that `pnpmfile`, `globalPnpmfile` or `patchedDependencies` names;
- a `package.yaml`, `package.json5` or `binding.gyp`, which pnpm reads or builds and the script does not parse;
- a `pnpm-workspace.yaml`, `pnpm-lock.yaml` or `.npmrc` outside the root, which an install there reads;
- a changed submodule, or a guardrail file that is a symlink, since the content is not in the diff;
- a guardrail file too large to read;
- a change to the script itself or to its workflow.

**The base branch's copy of the script judges the PR.** The workflow writes it out of git to a temporary file, so an edit to the script takes effect only after it merges. The script imports only Node built-ins for that reason: keep it so.

**The workflow file cannot protect itself.** A PR runs its own copy of it. Turn on "Require review from Code Owners" in the ruleset, with `.github/` and `.agents/scripts/` owned by admins as in the CODEOWNERS template, or enforce the workflow from an organisation ruleset. Without one of the two, this check can be edited away.

**A hook file's own imports are not followed.** Keep a hook in one file, or give the files it imports an admin owner.

**Settings are compared as pnpm reads them.** The script runs `pnpm config list --json` for each commit, in a temporary directory holding only that commit's settings files, and compares the outputs key by key. pnpm parses its own files, so it does not matter how a key is spelt in YAML. A test reads the real output and fails if pnpm stops printing a guardrail.

**The lockfile is read as text**, since the job installs nothing and Node has no YAML parser. The script checks its shape, because YAML can spell a bad value several ways: every entry under `packages:` must be its key line at an indent of two, followed at once by `resolution: {integrity: <algorithm>-<base64>}`, with the entry's fields at even indents below it. Match the digest by its own alphabet, because a `\S+` there lets `,"tarball":"..."` ride inside the braces, and fix the indent, because a list indented four deeper hides every entry. Do not swap in a YAML parser: it would come from the PR's own lockfile, and an npm alias can replace it with one that approves everything. When pnpm changes how it writes the lockfile, change the patterns and the test that reads the real one.

A failing PR passes once a **repo admin** approves its **head commit**. The script checks the repo permission, because team membership needs an org permission `GITHUB_TOKEN` cannot have. A review reruns the workflow, a later push needs a fresh approval, and a change request or dismissal withdraws one.

It is its own required check, not a job under `CI`, because a review reruns it, and a `CI` from a review-triggered run would replace the real one on the same commit. Merge groups skip the job, which reports Success.
