---
title: Renovate
tags: renovate, updates, release age
---

## Renovate

### Prerequisites

**None of this runs until the Renovate app is installed on the repo**, which needs an org owner; repo `maintain` is not enough. Grant it read access to **Dependabot alerts** at the same time, or that half of the advisory feed is silent with no visible failure. `osvVulnerabilityAlerts: true` is the backstop, so a missing grant degrades coverage rather than removing it.

There is **no onboarding PR** to wait for. `renovate.jsonc` is a recognised config filename, so the repo reads as onboarded and Renovate starts work on its next pass.

### Cadence and the release-age floor

**Renovate owns routine updates** (`renovate.jsonc`): one batch a month on the 1st, grouped by review risk, nothing automerged, and a three day `minimumReleaseAge`. Security advisories are unscheduled and open immediately.

The floor delays rather than blocks: Renovate takes the newest version that is old enough.

`pnpm-workspace.yaml` sets a matching floor in minutes (`minimumReleaseAge: 4320`), which is the half that covers **transitive** dependencies. Renovate's floor only applies to the packages the workspace declares; pnpm's applies on every resolution.

**`minimumReleaseAgeStrict` is `true`, so the floor is never bypassed silently.** When nothing in a range is three days old, resolution fails instead of taking the fresh version. That covers lock file maintenance too, which resolves the whole tree from scratch. With strict off, pnpm takes the fresh version and records it in `minimumReleaseAgeExclude`, but Renovate commits only `pnpm-lock.yaml`, so on a Renovate PR that record is lost. A `--frozen-lockfile` install checks the lockfile against the floor as well (seen on pnpm 12.16), so CI fails on a version that got in some other way. Leave `trustLockfile` unset: it skips that check. Setting `minimumReleaseAge` turns strict on by default; write it out anyway, so nobody loosens it by accident.

**A version under three days old gets in only by being approved by name.** Add it as an exact `name@version` under `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`.

- Never use a bare name, because that exempts every future version of the package.
- Like every `pnpm-workspace.yaml` key other than the catalogs, the entry fails the required dependency policy check until an admin approves the PR's head commit (`.agents/skills/ci-workflows/SKILL.md`), so the approval is literal.
- Wrap a scoped entry in double quotes (`- "@scope/name@1.2.3"`): YAML cannot start a plain scalar with `@`, and pnpm refuses to load the file.
- The `ERR_PNPM_NO_MATURE_MATCHING_VERSION` error lists every version that needs an entry, the fix's own fresh dependencies included.
- When they unblock a fix on a Renovate PR, add them on that PR's branch (see "Working with Renovate PRs"); otherwise add them in a small PR to the default branch.

**Renovate writes an entry itself on every security PR**, for the fixed package, whatever its age. There is no setting to turn that off (`updatePnpmWorkspace` in its npm manager), and it sometimes names the range floor rather than the version the lockfile installs. So on a security PR the fixed package installs even when it is fresh, and reviewing that line is the approval. Only a fresh **transitive** dependency still fails, as an artifact error on the PR. An entry does nothing once its version is past the floor or out of the lockfile, so prune it in the next lockfile PR.

For advisories Renovate skips both the schedule and `minimumReleaseAge` by default. `vulnerabilityAlerts` in the config still writes `minimumReleaseAge: null`, so the exception is visible. The security PR then opens the moment the advisory lands, as the prompt to approve the fix. The config also raises `rangeStrategy` to `bump`, so an advisory rewrites a catalog range or a one-sided override floor past the vulnerable version. Two-sided override values are left as written and the fix lands in the lockfile (`overrides-and-advisories`).

### The config

**It is `.jsonc` so each setting's reason lives next to it and Biome formats it.** Do not convert it to `.json`, or to `.json5`, which Biome does not read. Biome does not sort its keys: the order of `packageRules` decides which rule wins, and the comments refer to where things sit in the file.

**Rules match catalog depTypes, not manifest fields.** Every manifest entry is a bare `catalog:` reference, which Renovate skips as an unspecified version. What it updates are the catalog entries in `pnpm-workspace.yaml`, extracted as `pnpm.catalog.<name>` (`default`, `pinned`, `dev`, `peers`), and the overrides, extracted as `pnpm-workspace.overrides`. A new catalog needs a rule, or its entries fall out of every group.

- `default` is the production group. `dev` shares the "dev and CI tooling" group with the GitHub Actions, since neither reaches what ships to users and green CI is the whole check for both.
- `pinned` waits for a tick on the dependency dashboard. Its versions follow the dependency that sets the pin, so a standalone bump is the second on-disk copy the catalog exists to prevent.
- `peers` is `widen`, so only a new major opens a PR.

**Group by how a PR gets verified, not by manager or catalog.** Two groups that are checked the same way belong in one PR. A typical monthly batch is four PRs: production dependencies, isolated SDKs, dev and CI tooling, and toolchain. Lock file maintenance comes weekly on top. Isolated SDKs stay apart when they need a hand-run test of the flows they drive, and production dependencies because they get a click-through on the preview. "toolchain" is Node (the Dockerfile and `.nvmrc`), `@types/node` and pnpm, which is versioned by `packageManager` in the root `package.json` and extracts under the npm manager as depType `packageManager`.

**One rolling PR per rule, and no limits on how many.** `prHourlyLimit` and `prConcurrentLimit` are both `0`: the whole batch lands in one monthly window, so a cap would only leave the remainder on the dashboard until the following month. `rebaseWhen: behind-base-branch` keeps it to one PR per rule rather than one per version, since a newer version rewrites the existing branch, and keeps an open PR from going green against a stale base.

**`rangeStrategy` is `bump` at the top level, with two carve-outs.** The declared range is the source of truth and the lockfile is derived from it. Left at `auto`, the npm manager resolves to `update-lockfile` for any simple range, which produces PRs whose entire diff is `pnpm-lock.yaml`. The carve-outs are the peers catalog (`widen`) and the overrides (`update-lockfile`): both are ranges that mean "at least this", and `bump` would rewrite them into "at least whatever shipped last". A manifest that declares `engines` needs the same carve-out.

**`packageRules` order matters, so keep the file simple.** Renovate applies the rules in order and the last match wins each scalar field.

- The rule that ungroups majors comes first, then one contiguous block per group, so every rule naming a group sits next to the others with that name.
- A rule that groups a whole catalog or manager says `matchUpdateTypes: ["!major"]` itself, which keeps majors on their own wherever the block sits. Only a rule meant to regroup majors (a lockstep family, Node across the Dockerfile and `.nvmrc`) leaves it off, and it relies on coming after the major rule.
- Production comes **after dev and CI tooling**, so a rule that names the production group can pull a dev-catalog package into it.
- A rule matching an SDK family by name pattern comes after both catalog groups, and the security pins **after that**, so the pins win their group name back from a pattern that would otherwise pull a matching override floor into the one PR meant to be slow and hand-tested.

**Group names are plain words, not identifiers.** Renovate prints `groupName` as written in the PR title ("Update dev and CI tooling") and slugifies it into the branch (`renovate/dev-and-ci-tooling`). When the branch has to differ, set `groupSlug`.

**The security-pins rule matches both override depTypes.** The real ones live in `pnpm-workspace.yaml`; the second, `pnpm.overrides`, only exists so a pin does not silently fall out of the group if one is ever added to a manifest.

**Majors wait for a tick on the dependency dashboard.** Each one is still its own PR, but none opens until someone asks for it, so the monthly batch is the routine groups plus security. Security majors are the exception: `vulnerabilityAlerts` turns approval back off.

**Packages that only work at matching versions share a group:** `vitest` with `@vitest/*`, a framework with a config or plugin package that tracks its release line. Split, each half fails CI on its own. These rules come after the major rule so they win the group name back. A new lockstep family gets a rule here rather than a manual merge of two PRs.

- A family whose members share a catalog needs its rule for **majors only** (`matchUpdateTypes: ["major"]`). Below a major, the catalog group already holds both halves, and an all-types rule only splits them out into a PR of their own. That is why `vitest` patches ride in "dev and CI tooling".
- A family that spans catalogs needs its rule at **every** update type. With one member in `default` and the other in `dev`, the catalog groups would put them in different PRs. The rule names the production group, so the dev-catalog member follows the other into it.
- While a package has an open advisory, Renovate offers only the security fix for it and drops it from its normal group until that merges. So a production PR can show one member of a family without the other while a security PR is open.

**Security PRs ignore those groups.** `vulnerabilityAlerts` forces `groupName: null` and Renovate opens one PR per vulnerable package, so a vitest advisory moves `vitest` and leaves `@vitest/coverage-istanbul` on its exact peer pin. Unit tests still pass, so check `pnpm peers check` for an unmet peer the base did not have. The rest of the family follows on the Renovate branch itself, under the exception in "Working with Renovate PRs".

**`vulnerabilityFixStrategy` stays `lowest`.** `highest` takes the newest release of any kind, majors included, because the lookup filters only by fix version. That newer version then lands with an exclude entry Renovate wrote itself. Newer non-security versions come in the monthly batch.

**`@types/node` moves with the runtime.** It is in the toolchain group with `allowedVersions` capped at the `.nvmrc` major. Raise that cap in the same PR that bumps the runtime major, or the types fall behind the runtime again.

**GitHub Actions are pinned to commit digests** by `helpers:pinGitHubActionDigests`, with the tag kept as a comment. A tag can be moved by whoever controls the action; a digest cannot. Write a new `uses:` with a tag and let Renovate pin it. The pin itself skips the three-day floor, because it records the commit the tag already runs and so changes no code; later digest bumps keep the floor.

**Enable only the managers the team verifies** (npm, GitHub Actions and the Node runtime, typically). A toolchain owned by another team or pinned on purpose stays out of scope. If mise is used in the repo, it must never manage Node: it reads the root `.nvmrc` up the tree, Renovate's Node bump never updates `mise.lock`, and a job's `mise install --locked` then fails on the new version.

**`lockFileMaintenance` is what keeps the transitive tree fresh.** Every other rule acts on the packages the catalogs declare. This re-resolves the whole tree inside the ranges those already allow, which is where a stale lockfile mostly lives.

- It cannot be scoped, so it moves the isolated SDKs too; that is the cost of the coverage, and the reason its PR is read rather than skimmed. Close it on a week it looks wrong instead of turning it off.
- It runs **weekly** while routine updates stay monthly, because it is the only path for an advisory in a transitive package: `vulnerabilityAlerts` acts on what the workspace declares, and Renovate has no transitive remediation.
- Its schedule does not inherit the top-level one, so it is stated separately.
- It sets `minimumReleaseAge: null` because a lock file refresh carries no release timestamp, and the inherited floor would keep its `renovate/stability-days` check pending forever. pnpm's floor still covers what it resolves, and with strict on, a range with nothing old enough fails the refresh instead of taking a fresh version.

### Working with Renovate PRs

**Test a config change on a branch named exactly `renovate/reconfigure`.** It is the only branch where Renovate reads PRs by other authors: it validates the config, sets a `renovate/config-validation` status, and comments the PR list it would open. Never push to `renovate/configure`: Renovate only sees onboarding PRs it opened, so it commits its default config over the repo's. Any other `renovate/` name is ignored as an orphan branch.

**Commit to a Renovate branch only to finish what that PR started.** Renovate treats a foreign commit author as an edit and stops maintaining that branch: no rebase, no newer version, no reopen. So by default, anything a Renovate PR cannot do for itself goes in a separate PR.

The exception is a dependency fix that belongs to the PR itself, and those go on the Renovate branch so the PR merges with the fix instead of waiting on a second PR. That means:

- an advisory its own security audit still reports, with the catalog bump, the override for an exact pin, or the `minimumReleaseAgeExclude` entries that clear it
- a lockstep partner it left behind
- a cleanup it makes possible, such as a dead `allowBuilds` entry or a stale exclude

Before editing, fetch the branch and start from its current head, never from an older local copy, because Renovate force-pushes it on every rebase. Once a foreign commit is on it, the PR is yours to land: Renovate no longer rebases it, and ticking its rebase box throws the commit away. Code changes, such as the ones a major needs, still go in a separate PR.

**Every lock file maintenance review ends with a sweep of the exceptions.** Re-resolution is what makes them dead, so check each list against the new tree and remove what no longer holds, on the same branch:

- **`overrides`:** delete each security key, re-resolve, run `pnpm audit` and `node .agents/scripts/security-audit.mts`. If no advisory comes back, the parent now pins a patched version and the entry goes. A key that survives still has to match its comment: the parent and version it names, and an advisory that has not been withdrawn.
- **`minimumReleaseAgeExclude`:** an exact `name@version` older than the three-day floor is dead, because the floor admits it anyway. Check with `npm view <name>@<version> time`.
- **`ignoreGhsas`:** drop an entry once the package has left the tree (`pnpm why -r <package>`) or a patched version can be pinned instead.
- **`allowBuilds` and `packageExtensions`:** drop an entry whose package has left the tree.

Re-check any lockfile version that moves down after a removal. It means the override was forcing a version past the parent's own pin, which is fine when no advisory affects the pinned version.

**An isolated SDK bump is its own PR.** A blanket `pnpm update -r` moves every SDK of the family together, which is a change to a critical path and must not ride along in an unrelated change. Scope refreshes to the packages you mean.
