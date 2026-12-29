---
name: agent-tree-sync
description: >-
  Read when the user says to use, install, copy, update or sync this skills
  tree in a project, when a project's `.agents/` is edited, and when asked what
  a project changed that should go back upstream. Covers copying the tree into
  a project, recording which upstream commit it matches, logging every local
  change with its reason, taking upstream changes without losing local ones,
  and sending a local improvement upstream.
---

# Installing and syncing the tree

A project carries its own copy of this tree at `.agents/`. The copy is a fork: the project edits it freely, and that is where most improvements start. Two things keep a fork from rotting. It records which upstream commit it last matched, and it writes down every change it makes with the reason. With both, one command says what to send upstream and what to take from it.

In short:

- **Install by copying the upstream repository into `.agents/`, then record the upstream commit.**
- **Every change to `.agents/` in a project gets a line in `.agents/LOCAL.md`** in the same change, saying why and whether upstream should have it.
- **`node .agents/scripts/tree-status.mts --check` fails when a local change is not in the log**, or was edited after it was logged.
- **Updating is one command, `tree-update.mts`**, which merges and leaves a checklist of what needs a decision.
- **Never overwrite a file this project changed.** Merge it.
- **Upstream gets the general lesson, with product nouns, private paths and hosting details taken out.**

## Installing in a project

The upstream is the user's skills repository, a clone of which is on this machine. Ask for its path if you do not have it. It must have its work committed: a project can only record a commit that exists.

1. **Copy the tree.** Ask the user which way, as `.agents/skills/agent-project-setup/SKILL.md` says: a git subtree, which they run because it commits, or a plain copy, which you can make. For a copy, take every tracked file of the upstream except the dot files at its root, its `node_modules`, its `evals/` and its `docs/`, which are about the skills repository itself. `git -C <upstream> archive HEAD . ':!docs' ':!evals' ':!.*' | tar -x -C .agents` does that and takes committed files only. Never install it as a git submodule: a submodule's content is not in the project's diffs, so neither a review nor the dependency policy sees it. `skills/.gitignore` does come along: it keeps Emil's paid skills out of the project's history.
2. **Record the commit**: `node .agents/scripts/tree-status.mts --upstream <path> --record`. It writes `.agents/UPSTREAM.json` with the upstream's source, the commit and the date, and `.agents/UPSTREAM.lock.json` with the hashes the check compares with. Commit both. The clone's path goes in the local git config, never in a tracked file.
3. **Create `.agents/LOCAL.md`** from `.agents/templates/LOCAL.md`.
4. **Wire it in**, as `.agents/README.md` describes under "Installing into a project": the root `AGENTS.md` from its template, listing only the skills that apply, with the rest named under `unusedSkills` ("How a project picks its skills"), the package scripts, the Biome config, `pnpm agents:link`, then `pnpm validate`. Add `"agents:status": "node .agents/scripts/tree-status.mts --check"` to the root scripts and to the project's `validate`, so an unlogged local change fails the gate.
   **Biome must not read the tree.** `.agents/biome.json` is a root config, and Biome stops with "Found a nested root configuration" when it meets a second one. The project's `biome.jsonc` excludes the tree with `"!.agents"`, `"!.claude"` and `"!.cursor"` in `files.includes`, as `.agents/templates/biome.root.jsonc` does. Add them to an existing config. Never delete or edit `.agents/biome.json` to silence the error. A project that deleted it earlier adds the exclusions, restores the file and removes its `LOCAL.md` entry.
5. **Fill in what is the project's own**: the `@scope`, the catalogues in `shared-libraries`, `ui-primitives` and `analytics`, the gate commands. These are local changes like any other, so each goes in `LOCAL.md`, marked project-only. Then run `node .agents/scripts/tree-status.mts --log`, and `pnpm validate` again.
6. **Add the project's path** to `docs/intent.md` in the upstream repository, under "Projects using this tree", so a maintenance pass can find its feedback log. Leave that as a working-tree edit there for the user to commit.
7. **Emil's paid skills.** Run `node .agents/scripts/emil-skills.mts --status`. When it says free, ask the user whether they have a licence, and if so give them the command to run themselves (`.agents/skills/ui-emil/SKILL.md`). Never ask for the token.

A new project does all of this inside its kickoff. `agent-project-setup` says when.

## Changing the tree in a project

Edit `.agents/` in the project like any other code, in the task that needs it. That is how the tree is meant to improve: the rule is written where the lesson was learned.

**In the same change, add the edit to `.agents/LOCAL.md`**: the file, what changed, why, and one of three verdicts.

- **Upstream.** The lesson holds for any project on this stack. It should go back.
- **Project-only.** It names this product, its vendors, its catalogue or its decisions. A vendor skill is always this.
- **Undecided.** Say what would decide it.

Then run `node .agents/scripts/tree-status.mts --log`. It accepts the changes the log names, at their present content. A later edit to the same file fails the check again until its entry is brought up to date and `--log` is run once more. Name each path exactly, in backticks. A directory ending in `/` covers its files.

**Keep one entry per difference that still exists.** When a change is taken back or lands upstream, its entry goes. Git holds the history.

A new skill, rule file, script or template is logged the same way. So is deleting or disabling something upstream ships, with the reason, or the next sync will bring it back.

The project's `validate` runs the check, so a change that skipped the log fails the gate with the paths it missed.

## Taking upstream changes

Update a project only when the user asks for that project. Work in its own worktree.

1. **Make sure the upstream clone is current.** The user pulls it, or tells you it is. Only committed work is taken.
2. **Preview**: `node <upstream>/scripts/tree-update.mts --root <project> --dry-run`. Run the script from the upstream clone, not from `.agents/`, so the newest one does the work. It prints what will need a decision, with the `UPGRADING.md` entries the project has not seen.
3. **Update**: the same command without `--dry-run`. It refuses to run over uncommitted changes in `.agents/`. It merges upstream's changes with the project's, follows skills that were renamed, writes the result to the working tree and commits nothing. To undo it, the user discards the changes.
4. **Settle `.agents/UPDATE.md`**, item by item:
   - **Conflicted scripts come first**, since `tree-status.mts` cannot run while it holds a marker. Where upstream has taken the project's fix, take upstream's file whole: `git -C <upstream> show HEAD:scripts/tree-status.mts`.
   - **Conflicts** are marked in the files, with the version both sides started from in the middle. The project's rule wins unless the user says otherwise. Ask when upstream contradicts a decision `LOCAL.md` gives a reason for.
   - **Edited here, removed upstream**: the notes say what replaced the file. Move what still matters there, then delete it.
   - **Deleted here, changed upstream**: it stays deleted. Ask only when the reason in `LOCAL.md` no longer holds.
   - **New and removed skills**: bring the root `AGENTS.md` index, `unusedSkills`, the brand record and the project's own skills in line.
   - **What changed upstream** lists what to do outside `.agents/`, such as a workflow to copy again.
5. **Read the cleanly merged files the project had edited.** Git merges lines, not meaning: two rules can now contradict each other in one file.
6. **Bring `LOCAL.md` up to date**: new paths for moved files, no entry for a change upstream now has, and a line for each upstream change that was declined.
7. **Delete `UPDATE.md`, run `node .agents/scripts/tree-status.mts --log`, then the project's `validate` and gate.** The check fails while `UPDATE.md` or a conflict marker is left.
8. Tell the user what was taken, what was merged and what was declined.

A declined change stays declined: the next update starts from this version, so it asks again only when upstream changes the same lines.

Review it as a light change unless a workflow skill changed. `node .agents/scripts/tree-status.mts` shows at any time what differs in each direction.

## Sending a change upstream

When the user asks what should go upstream, or a maintenance pass collects it:

1. Run the status command and read `LOCAL.md`. The candidates are the "only here" and "changed in both" files whose log entry says upstream, and the undecided ones, which you put to the user.
2. **Generalise before moving anything.** Replace the product's name, its vendors, its package scope, its domain nouns and its real paths with the generic forms the upstream already uses (`@scope/...`, "a provider", "an upstream", "a configured entity"). A rule that cannot be stated without the product is project-only after all.
3. Apply it to the upstream repository as a task there, in that repository's own worktree: the skill edit, the README tables and `templates/AGENTS.md` if a skill was added, the lock entry if it was forked from somewhere. When a project has to do something about the change, or a skill or rule file moved or went, raise the version in `package.json` and add an entry to `UPGRADING.md`. Run that repository's `validate`, typecheck and tests.
4. Leave the change in the upstream worktree for the user to review and commit. Never commit or push for them.
5. The project gets it back with its next update. The merge finds the same text on both sides, and the `LOCAL.md` entry goes then. Until that update, mark the entry as sent, with the upstream commit.

A project-only entry stays in `LOCAL.md` for as long as the difference exists. It is the list of everything this fork does on purpose.

## What the files are

| File                              | Holds                                                                            | Who writes it                                 |
| --------------------------------- | -------------------------------------------------------------------------------- | --------------------------------------------- |
| `.agents/UPSTREAM.json`           | The upstream's source, the commit this copy is level with, and the date          | `tree-status.mts --record`, `tree-update.mts` |
| `.agents/UPSTREAM.lock.json`      | The hash of every upstream file at that commit, and of every logged local change | the same, and `--log`                         |
| `.agents/LOCAL.md`                | Every local change, its reason and its verdict                                   | Whoever makes the change, in that change      |
| `.agents/UPDATE.md`               | What an update left to settle. Exists only until it is settled                   | `tree-update.mts`                             |
| `UPGRADING.md`                    | What each version moved, and what a project has to do                            | Whoever changes the upstream                  |
| `docs/intent.md`, in the upstream | What the user wants and why, and the projects using the tree                     | Whoever installs it, or hears a goal          |

The first four are the project's own and are never compared with upstream or sent to it. After a merge conflict in `UPSTREAM.lock.json`, take either side and run `--log`.

## Keeping this skill true

This skill is the instruction an agent follows when the user says "use my skills here". When the install steps, the script's flags, the file names or the layout of the tree change, change this skill and `.agents/README.md` in the same change. The validator fails on a script path named here that no longer exists, and `.agents/skills/agent-skill-maintenance/SKILL.md` rereads this skill against the scripts on every pass.
