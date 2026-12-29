# Local changes to the agents tree

<Copy to `.agents/LOCAL.md`. Every change this project makes to `.agents/` gets an entry here in the same change. `node .agents/scripts/tree-status.mts --check` fails when a changed file is not named, or was edited after it was logged. After writing an entry, run the script with `--log`. Name each path exactly, in backticks. Remove an entry when its difference is gone. `agent-tree-sync` in `.agents/skills/` says how the entries are used. Newest first.>

Verdicts: **upstream** (holds for any project on this stack, send it back), **project-only** (names this product, its vendors or its decisions), **undecided** (say what would decide it), **sent** (now upstream, with the commit).

## <YYYY-MM-DD> <short title>

- **Files:** `<skills/name/SKILL.md>`, `<skills/name/rules/rule-id.md>`
- **Change:** <what was added, changed, removed or declined>
- **Why:** <the task or correction that led to it>
- **Verdict:** <upstream | project-only | undecided: ... | sent in <commit>>
