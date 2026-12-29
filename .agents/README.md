# `.agents/`

Meeplewall's copy of a skills tree kept in a repository of its own. It is a fork: `UPSTREAM.json` records the upstream commit it matches, and `LOCAL.md` logs every local change with its reason. `.agents/skills/agent-tree-sync/SKILL.md` says how to take upstream changes and send improvements back.

## Layout

```
skills/<name>/SKILL.md   a rule set, loaded on demand
            rules/*.md   one rule per file, for the large skills
wrappers/claude/         Claude Code settings and subagents (reviewer, lens reviewer, app inspector, implementer)
templates/               the specs, ADR, security model and local-log templates
scripts/                 the validator, the symlink manager, the change log check, the updater, the paid skills' installer and the spec proof check, with tests
githooks/                the git hooks, run in place
skill-lock.json          where each forked skill came from
UPSTREAM.json, LOCAL.md  the commit this copy matches, and its local changes
UPSTREAM.lock.json       the hash of every upstream file at that commit
UPGRADING.md             what each upstream release asks of a project
```

The root `AGENTS.md` indexes every skill here. `pnpm agents:link` links `.claude/` to `wrappers/claude/` and `skills/`; `pnpm validate` checks the tree, the log and the spec proofs; `pnpm test:scripts` runs the scripts' tests.

## The layers

**`AGENTS.md` at a directory root** is always on: the repo root holds the universal rules, a workspace root holds that workspace's. The root is budgeted at 8 KB, a nested file at 3 KB.

**A skill** is loaded on demand, when its description matches the task. Write the description as when to read it, not what it is.

A rule a reviewer must catch from a diff alone goes inline in an `AGENTS.md`. Everything long or domain-scoped is a skill.

## Keeping it current

Anything a task teaches that is not written down goes into the skill that owns the area, in the same change, with a `LOCAL.md` entry. A rename or removal in the code updates every file here that names it.

## The paid skills

`ui-emil` builds on Emil Kowalski's paid skills, which each developer installs with their own licence: `node .agents/scripts/emil-skills.mts`, or `--from <checkout>` to copy them from another checkout on the same machine. `--status` lists what is there. They are ignored by git and must never be committed or quoted in a committed file. Without them, the rules in `ui-emil` stand alone.

## Adding a skill

1. Create `skills/<name>/SKILL.md` with frontmatter. `name` equals the directory name; `description` says when to read the skill, in at least 40 characters.
2. If it is large, split it into an index plus `rules/<id>.md`, and list every rule in the index as ``- `<id>` ``.
3. Add it to the root `AGENTS.md` index and log it in `LOCAL.md`.

Run `pnpm validate`. Its errors name the fix. It checks structure, not truth: a sentence naming something that no longer exists is the change's own job to fix.
