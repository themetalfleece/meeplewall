# Upgrading a project's copy of this tree

`agent-tree-sync` is the procedure. `scripts/tree-update.mts` does the merge and copies the entries below that a project has not seen into its `.agents/UPDATE.md`.

One entry per version, newest first. An entry says what a project has to know or do, not everything that changed: what moved where, what it must change outside `.agents/`, and what now fails that used to pass. The version is the one in `package.json`.

## 0.3.1 (2026-12-27)

Two corrections to the rules 0.3.0 added.

**A computed join is turned round with a guard.** The example in `query-performance` cast part of a key to a uuid with nothing to stop the cast on a key of another shape, which throws. It now tests the key's whole shape first.

**A cache fingerprint is a digest of ids and `xmin`.** `caching` also offered the newest `updated_at` with a count, which misses a write that does not set the column and one that commits late with an earlier time.

**To do in the project:**

- Search for a join that casts part of a text key, and for a cache key made from `updated_at`, written after the 0.3.0 text. Correct each.

## 0.3.0 (2026-12-27)

A copy already on `c666639` has the browser-run part below. The database and caching parts are new.

**The whole browser suite runs rarely, and every other run is aimed at the change.** `agent-review-loop`, its `round-check` rule, is the one place that says when. "The full gate" is now "the full run": every spec, every engine and a fresh copy in one run, at the end of a whole numbered milestone, before a release, for an upgrade of the framework outside any milestone, or when the user asks. A task, a batch and a sub-milestone end with "the branch check", which runs the specs the branch reaches. A failed full run is not repeated: its failures are fixed together, and only those specs and the ones the fixes reach run again.

**Database speed and caching have an owner.** The `query-performance` rule in `database` covers statement counts, limits, paging, indexes and plans. The new `caching` skill covers which layer, keys, lifetimes and clearing. The `performance-review` lens now also runs on a query, a table, an index, a cached read, or a write to something cached.

**To do in the project:**

- Add `caching` to the root `AGENTS.md` index, or to `unusedSkills` when nothing is cached. A project's own rules on queries and caches stay where they are: keep the ones that name its tables and helpers, and drop the ones these files now say.
- Check the existing code once against both: an index on every foreign key's referencing column, no query per row, a limit on every list, a retention rule on tables that only grow, and a list of who clears each cached read.
- Take the new sentence on browser specs into the root `AGENTS.md`, under "Before you finish", and name there the browser project a targeted run uses.
- If a script runs the whole gate in one go, give it a way to leave the browser suite out, so a branch check can add its own specs.
- Take the browser jobs of `ci-app.yml` and `e2e.yml` from the templates: a PR runs the specs it changes, the merge group the whole Chromium suite, and every engine runs weekly. The weekly cron string is in three places in `e2e.yml`.
- Drop any local rule that asks for a full run per task, per sub-milestone or on `main` after a merge.

## 0.2.0 (2026-12-26)

The first version with upgrade notes. It covers every copy older than it.

**Emil Kowalski's skills are the one source of interface taste.** The moodboard and the other styles are gone. The brand record and the choice of a direction are in `ui-design`.

| Was                                                                                                     | Is now                                                                        |
| ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `ui-motion`                                                                                             | `ui-emil`, rule `motion-mechanics`                                            |
| `ui-layout-shift`                                                                                       | `ui-emil`, rules `steady-layout`, `shift-causes`                              |
| `ui-stress-test`                                                                                        | `ui-emil`, rules `stress-testing`, `worst-case-values`                        |
| `ui-style-emil`                                                                                         | `ui-emil`                                                                     |
| `ui-unslop`                                                                                             | `ui-review`, rule `design-tells`                                              |
| `ui-moodboard`                                                                                          | `ui-design`, and `ui-emil`, rule `interface-options`                          |
| `ui-style-taste`, `ui-style-hallmark`, `ui-style-astryx`                                                | removed                                                                       |
| the duration and curve tables of `ui-motion`                                                            | `ui-emil`, "Motion tokens"                                                    |
| `agent-review-loop`, "The round check", "The full gate", "The tree's fingerprint"                       | `agent-review-loop`, rules `round-check`, `watching-readers`                  |
| `agent-review-loop`, "Acting on a round's findings", "The cases that stop for the user"                 | its rule `after-findings`                                                     |
| `agent-code-review`: base branch, findings format, checklist, gate, built-in command                    | its rules `base-branch`, `findings-format`, `general-review`                  |
| `agent-app-check`, "The inspector's ground"                                                             | its rule `inspectors-ground`                                                  |
| `analytics`, "Trackers that observe state"                                                              | rule `state-trackers`                                                         |
| `analytics`, "SDK init quirks", "Storage and cardinality", "Not wired, deliberately"                    | rule `provider-setup`                                                         |
| `ci-workflows`: what a PR runs, deploys and the image, the audit and dependency policy, the merge queue | rules `affected-tasks`, `deploys-and-image`, `security-checks`, `merge-queue` |
| `package-management`: Renovate, overrides and advisories                                                | rules `renovate-updates`, `overrides-and-advisories`                          |
| `ui-primitives`: tiers, where a new primitive goes, icons, social cards                                 | rule `new-primitives`                                                         |
| `ui-emil`, `fluid-interfaces`, "Type details"                                                           | rule `interaction-style`, "Type details"                                      |
| `ui-emil`, `fluid-interfaces`, "The eight foundations"                                                  | same rule, "Orientation and control"                                          |
| `ui-emil`, `stress-testing`, "The catalogue"                                                            | rule `worst-case-values`                                                      |
| `ui-emil`, bounce and spinner timing in `motion-mechanics`                                              | `ui-emil`, "Bounce and pending feedback"                                      |

A local edit to a removed style that is still wanted goes to the skill that owns its subject: `ui-marketing` for page imagery, set pieces and copy, `ui-design` for composition, the brand record for a palette or type pairing.

**To do in the project:**

- **Read what the settings now allow.** `wrappers/claude/settings.json` no longer refuses `git push`, `git commit --amend`, `git rebase`, `git stash create`, `store` and `apply`, `gh pr create` and `gh pr edit`. `agent-git-policy` allows them only when the user asks. A project that wants them refused keeps those lines as a local change. It also turns AI attribution off.
- Name `ui-emil` in the root `AGENTS.md` index and take the old names out of it, out of `unusedSkills` and out of the brand record.
- Take upstream's `scripts/tree-status.mts` and its test whole if they conflict. The two common local fixes, leaving out `docs/` and `evals/` and passing without a clone, are in it.
- If the project uses the dependency policy, copy `.agents/templates/github/workflows/dependency-policy.yml` over the project's copy. A PR is now judged by the policy script on its base branch, and an edited base branch runs the check again. The policy also covers pnpm hook files, patches, `package.yaml`, `package.json5`, `binding.gyp`, nested lockfiles and submodules, so copy the new lines of the `CODEOWNERS` template too.
- Add `"!.agents"`, `"!.claude"` and `"!.cursor"` to `files.includes` in the project's `biome.jsonc`, and restore `.agents/biome.json` if the project deleted it.
- **Font sizes are now `rem`.** Convert the font-size tokens from `pt` (divide by 12), set `body` to `1rem`, and give a text box with a fixed `px` height a `min-height`. Or state another convention in the root `AGENTS.md`.
- Bring the motion tokens in line: `--ds-duration-fast` and `--ds-duration-exit` between 125 and 150 ms, `exit` off tooltips and small popovers, springs with no bounce by default.
- On submit buttons, replace `disabled` with `aria-disabled` while a request runs, and ignore the second press.
- Give paginated pages their own canonical and take off their `noindex`. Make the sitemap answer 503 when its data cannot be read, and drop invented dates.
- **Change `lint`, `format` and `format:check`** to the commands in `README.md`, "Installing into a project", then run `pnpm format` once. They now sort imports and JSON keys, as the pre-commit hook does.
- **Split the end-to-end commands** (`testing`): `test:e2e` is the browser suite in Chromium with no outside network, `test:e2e:all` runs every engine, and `test:live` holds the suites that read live services, with a Vitest config of their own.
- In `pnpm-workspace.yaml`, add `injectWorkspacePackages: true` (pnpm ignores it in `.npmrc`) and `catalogMode: strict`.
- Merge the new overrides of `templates/biome.root.jsonc` and list the project's SDK packages in them. Delete the `index.ts` files that only re-export, and rename the icon list to `Icon.ts` with its `exports` entry.
- Copy the workflow templates and the setup action again: new action versions, pnpm without Corepack, and the browser suite in `ci-app.yml`. In `turbo.json`, add `!**/vitest.*.config.*` to the inputs of `transit` and the app build.
- **Any engineer now approves dependencies.** Copy the `CODEOWNERS` template's dependency block only together with the required Dependency Policy check, and make sure no job with deploy credentials runs a `package.json` script.
- **Rename `renovate.json5` to `renovate.jsonc`**, quote its keys, drop the trailing commas, and rename it in `CODEOWNERS`, so Biome formats it. Delete the old file in the same change.
- Optional, per person: install Emil's paid skills with `node .agents/scripts/emil-skills.mts` (`ui-emil`). At its prompt, paste the token or the whole `npx @aiforui/install@latest --token=...` command.

**What behaves differently:**

- `tree-status.mts --check` compares with `.agents/UPSTREAM.lock.json` and needs no clone of the skills repository. It now also fails when a file is edited after it was logged. After updating `LOCAL.md`, run it with `--log`.
- `LOCAL.md` has to name a path exactly, in backticks. A longer path that contains it no longer counts.
- The path of the clone moved from `UPSTREAM.json` to the local git config, so no machine path is committed.
- `link-agent-config.mts --override` no longer deletes a directory.
- A git submodule is not a supported way to install the tree.
