---
title: Worktree setup and bootstrap
tags: workflow, git, worktree, bootstrap
---

## Worktree setup: resume first, branch next, fresh last

Two values drive the setup:

- **The source repo** is the canonical checkout, the first entry of `git worktree list`. That is the directory the session started in, unless the session started inside a worktree.
- **The id** is the branch name the user gave, or the tracker's branch name, or a short kebab-case name for the change when neither exists.

**A sub-issue uses its parent's branch and worktree.** When the task is a child of a tracked parent issue, resolve the parent's id and use that for the whole setup, so related work lands on one branch. Nested deeper than one level, walk up to the top-most ancestor that has a worktree.

Conventions:

- **Worktree path:** `<parent-of-repo>/<repo-basename>-worktrees/<id>`, a sibling directory named after the repo. Never hard-code a worktrees directory name. It must reflect the actual repo or it is actively misleading.
- **Branch name:** the same `<id>`, matching the worktree directory exactly.
- **Working directory:** that worktree. Do all reads and edits there, not in the primary checkout.

If the user says to work in the current checkout, do that and skip this section.

Probe first, then pick the first matching case. **Do not fetch or create a branch unless you fall through to Case 3.**

```bash
REPO=$(git worktree list --porcelain | sed -n '1s/^worktree //p')
WORKTREE="$(dirname "$REPO")/$(basename "$REPO")-worktrees/<id>"

git -C "$REPO" worktree list --porcelain | grep -q "^worktree $WORKTREE$" && WORKTREE_EXISTS=1 || WORKTREE_EXISTS=0
git -C "$REPO" show-ref --verify --quiet "refs/heads/<id>" && BRANCH_EXISTS=1 || BRANCH_EXISTS=0
```

**Case 1, worktree exists.** `cd` into it and continue. Do not pull, rebase or recreate the branch, and **skip bootstrap**: it already ran. That worktree's state is what you resume from.

**Case 2, branch exists but worktree does not.** Attach a worktree to the existing branch. No `-b`, and no pull, since the branch already points where it should.

```bash
git -C "$REPO" worktree add "$WORKTREE" <id>
```

**Case 3, neither exists.** Fetch, and branch from the remote's `main`. Never check out or pull in the canonical checkout: the user may be working there, and switching its branch moves their files.

```bash
git -C "$REPO" fetch origin main
git -C "$REPO" worktree add "$WORKTREE" -b <id> origin/main
```

Branching from the fetched ref is non-negotiable: branching off a stale local `main` causes conflicts with what has already merged. If the repository has no `origin`, branch from the local `main` and say so. If the fetch fails, stop and ask the user.

Never delete a worktree. The user removes them after merging.

### Use the `.nvmrc` Node for every command

The machine's default `node` is not the repo's. Run every `pnpm`, `node` or `npx` command under the version in `.nvmrc`, the one CI uses. Shell state does not persist between tool calls, so prefix each call:

```bash
source ~/.nvm/nvm.sh && nvm use --silent && pnpm test
```

Never change repo code or config to make a different Node version pass. A failure that only reproduces on another Node is the runtime, not the change.

### Bootstrap, Cases 2 and 3 only

A fresh worktree has no `node_modules`, no env files, and none of the gitignored per-machine config.

**Env files are copied in full from the canonical checkout.** Byte for byte, the entire file. Do not symlink, do not copy a subset of keys, and do not seed from `.env.example` or any other template: example files drift out of date and never hold secrets. If a needed env file does not exist in the canonical checkout, stop and ask the user rather than fabricating one.

The canonical checkout is `$REPO` from the probe above. In a monorepo the env file a build actually reads lives in the app directory, such as `apps/web/.env.local`, not at the repo root. Copy both levels. A workspace package has no env file of its own (`.agents/skills/env-config/SKILL.md`).

```bash
cd "$WORKTREE"

SOURCE_ENV_DIR="$REPO"
for f in .env .env.local .env.development.local .env.production.local; do
  [ -f "$SOURCE_ENV_DIR/$f" ] && cp "$SOURCE_ENV_DIR/$f" "$f"
done
for app in apps/*/; do
  for f in .env .env.local; do
    [ -f "$SOURCE_ENV_DIR/$app$f" ] && cp "$SOURCE_ENV_DIR/$app$f" "$app$f"
  done
done

source ~/.nvm/nvm.sh && nvm use --silent
pnpm install --prefer-offline
node .agents/scripts/emil-skills.mts --from "$REPO"
```

The last line copies Emil's paid skills when the canonical checkout has them, and does nothing when it does not. They are ignored by git, so a new worktree starts without them (`.agents/skills/ui-emil/SKILL.md`).

Never copy or symlink `node_modules/`, `.next/`, `tsconfig.tsbuildinfo` or any build cache. They stay per-worktree.

If `pnpm install` warns that the lockfile and `package.json` are out of sync, treat that as a real signal, likely a missing lockfile update on the branch, not noise.

**After editing a workspace package's source, re-run `pnpm install` when the workspace injects its packages.** Injection copies rather than symlinks, so a dev server otherwise keeps serving the stale copy.

**A dev server that claims a fixed hostname or port fails while another checkout holds it.** If the project's root `AGENTS.md` lists a worktree variant of the dev script, use that in a worktree. If starting it needs something only a person can do, such as a step that asks for `sudo`, ask the user instead of working around it.
