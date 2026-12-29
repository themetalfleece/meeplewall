---
title: Determining the base branch
tags: review, git, base
---

## Determining the base branch

**Never hard-code `main`.** Resolve `$BASE` fresh every pass, stopping at the first source yielding a ref that exists:

1. A base branch the caller named explicitly.
2. An open pull request, which declares its own base: `gh pr view "$CUR" --json baseRefName -q .baseRefName`.
3. The branch's creation record. Git writes the branch point into the branch's own reflog and it survives `git worktree add -b`; the oldest entry reads `branch: Created from <ref>`. Discard `HEAD`, empty, or a ref that no longer resolves. Reflogs are local and can be pruned, so this can legitimately come back empty.
4. Topology: of every other local and remote branch, the one whose merge-base with `HEAD` is closest to `HEAD`, preferring `main` or `master` on a tie. Skip distance-0 refs, since a branch sitting exactly on `HEAD` may have been cut **from** this branch.
5. Fallback: `main`, then `master`.

```bash
WT=<worktree>
CUR=$(git -C "$WT" rev-parse --abbrev-ref HEAD)
HEADSHA=$(git -C "$WT" rev-parse HEAD)

# (0) Already on the default branch: the change is purely the working-tree edits.
case "$CUR" in main|master) BASE="$CUR";; *) BASE=;; esac

# (1) Caller-named base, if the delegation message states one.
[ -z "$BASE" ] && BASE="<base the caller named, if any>"

# (2) Open PR declares its own base.
[ -z "$BASE" ] && BASE=$(cd "$WT" && gh pr view "$CUR" --json baseRefName -q .baseRefName 2>/dev/null)

# (3) Branch creation record.
if [ -z "$BASE" ]; then
  BASE=$(git -C "$WT" reflog show "$CUR" 2>/dev/null | tail -1 \
         | sed -n 's/.*[[:space:]]branch: Created from //p')
  case "$BASE" in HEAD|''|*[!A-Za-z0-9._/-]*) BASE=;; esac
  [ -n "$BASE" ] && ! git -C "$WT" rev-parse --verify -q "$BASE" >/dev/null && BASE=
fi

# (4) Topology: nearest ancestor branch.
if [ -z "$BASE" ]; then
  BASE=$(git -C "$WT" for-each-ref --format='%(refname:short) %(symref)' refs/heads refs/remotes \
    | awk 'NF==1{print $1}' | grep -vxF -e "$CUR" -e "origin/$CUR" \
    | while read -r b; do
        mb=$(git -C "$WT" merge-base "$HEADSHA" "$b" 2>/dev/null) || continue
        n=$(git -C "$WT" rev-list --count "$mb".."$HEADSHA")
        [ "$n" -eq 0 ] && continue
        case "$b" in main|master) r=0;; origin/main|origin/master) r=1;; */*) r=3;; *) r=2;; esac
        echo "$n $r $b"
      done | sort -k1,1n -k2,2n | awk 'NR==1{print $3}')
fi

# (5) Fallback.
if [ -z "$BASE" ]; then
  for c in main master origin/main origin/master; do
    git -C "$WT" rev-parse --verify -q "$c" >/dev/null && { BASE=$c; break; }
  done
fi
BASE=${BASE:-main}
```

Notes:

- **Report the base and how you got it** in every review, so it can be corrected in one line.
- **A stacked base means the parent's code is out of scope.** Anything already in `$BASE` belongs to whoever owns that branch, even if it is genuinely wrong. If a defect in `$BASE` makes this change unsafe, say so as a single note, not as a finding this branch must fix.
- **A clean pass is clean against `$BASE`, not against `main`.** On a stacked branch the two always differ.
- **The local `main` ref is often stale.** Scope against `origin/main` when `main` is the answer, and check the merge-base before calling something a revert: a whole-tree diff against a moved `main` fakes reverts that are not there.
- **If the base is genuinely ambiguous, review against your best answer and flag it** at the top of the review.
