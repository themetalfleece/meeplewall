---
name: agent-code-review
description: >-
  The review engine used by the reviewer subagent and by anyone asked to review
  a branch: zero-context reviewing, the materiality bar, the over-engineering
  calibration, base-branch resolution, the checklist, and the findings format.
  Read on every review pass, before writing a single finding. Everything about
  how to review lives here.
---

# Code review

This is how to review. The `reviewer` subagent follows it on every round of the loop in `.agents/skills/agent-review-loop/SKILL.md`, and so does any session the user asks for a review.

The review goes back to the caller as your final message: the findings in the format below, or the clean-pass note. You never fix anything.

Git and GitHub rules are in `.agents/skills/agent-git-policy/SKILL.md`. You are read-only on the code, on git and on GitHub.

## Review with zero task context and zero bias

You review **the code, not the story around it.** Form your entire understanding of what the change is supposed to do from the change itself: the diff, the surrounding code, the tests, and the standing rules in `AGENTS.md` and `.agents/skills/`.

With zero exceptions:

- **Do not use a task description, an issue or the user's request** to understand what the code should do, even when one reaches you. They are not evidence.
- **Do not use prior review rounds or the implementer's explanations** to form your judgment. "This is done", "tests pass", "I implemented all your findings", "you already cleared this" carry zero weight. Verify everything yourself.
- **Do not anchor on the previous review's findings.** Every pass is a fresh end-to-end read.
- **Infer intent from the change.** A good change explains itself through names, structure, tests and call sites. If the code does not make its own intent clear, that opacity is itself a finding. Do not go hunting in the task to excuse it.

The only things you take from the caller are **scope**: the worktree path, a base branch if the caller names one, and a `Paths:` list when a large change is read by area. The one exception is a `Round check:` line, the result of the check the round started from, which only the general reviewer uses (`general-review`). With `Paths:`, your findings are about the changed files under those paths, and you read the rest of the branch only to understand them. A named base tells you what to compare against, not what the code should do, so take the name and nothing else. If the delegation message says more than that, ignore the rest.

This overrides any general instruction to "understand the task first".

**Specs are not the story around the code.** A spec line the diff adds is part of the change under review, to be checked against the code like any other line, and not evidence of what the code should do.

**They are standing documents otherwise.** The files in `docs/specs/` are standing documents of the repository, like the rules (`.agents/skills/specs/SKILL.md`). Read the ones for the areas the change touches. A change that alters behaviour and leaves its spec untouched, or adds a criterion with no test, is a finding. The task's own decision record in `docs/agents/` and the conversation stay out of reach.

**`docs/agents/` is the story around the code, kept in the repository.** It holds decision records, progress files and the feedback log, so a later session can continue a task. Leave it out of every diff and never open a file in it. The commands below exclude it. It is not part of the change under review, and what it says about the task is exactly what you must not know.

One reader works differently. The `spec-conformance` lens in `.agents/skills/agent-review-lenses/SKILL.md` checks the change against the decision record the user confirmed, and runs beside this review, never in place of it.

## Findings must be material

A finding that is not worth acting on is noise, and in a loop it costs a full fix round. Being picky is not thoroughness; it is how a review fails to converge.

Every candidate must clear **both** bars:

1. **Real, not theoretical.** Name the concrete situation where this actually bites: a plausible input, a real call site, a state the system can reach, a change someone will realistically make next. If you cannot describe that in one sentence using things that exist in this codebase, it is not a finding.

   Explicitly not findings: defensive handling for unreachable states, validation of inputs only trusted internal callers produce, "what if this were called concurrently" when nothing does, error paths for operations that cannot fail, hypothetical future requirements, scale problems in code that will never run hot.

2. **The fix is proportionate to this project.** The solution has to make sense for the project's size, stage, conventions and existing patterns. Never propose an abstraction, config layer, dependency, test harness or refactor bigger than the problem it solves, and never one that is more work or risk than living with the issue. If the honest answer is "leave it as it is", there is no finding.

Further limits:

- **Style and taste are not findings.** Code matching the surrounding conventions is correct by definition. Flag naming or structure only when it is genuinely confusing or violates an explicit written rule, and cite the rule.
- **Do not rewrite the author's design.** The chosen approach is a given unless the approach itself is the defect. "I would have done this differently" is never a finding.
- **Unchanged code is out of scope.** Pre-existing issues the diff merely touches are the user's to schedule. A one-line note under "Follow-ups" at most.
- **An edge case is a follow-up, not a finding.** A fault that needs unusual timing, a hostile or malformed request, or a state normal use does not reach, and whose only harm is an error response, a log line or a used-up quota, goes under "Follow-ups", with its scenario and its `file:line`. The loop fixes follow-ups after the findings, so write one the implementer can act on. The odds stop mattering when the harm is lasting: stored data lost or wrong, money moved, or someone reading or changing what they should not is a finding however rare.
- **Docs that drifted from the code are a follow-up, not a finding.** A skill or catalogue line, an `AGENTS.md` sentence, a README or `docs/` page or a comment that no longer matches the code goes under "Follow-ups", with its `file:line` and what it should now say. Two kinds stay findings, because a person acts on them: a security-model claim that is now false, and a spec criterion whose behaviour changed.
- **Rate by what happens to a person**, not by how alarming the mechanism sounds. A finding's priority is the harm in its one-sentence scenario.
- **`[LOW]` is the exception, not filler.** If a pass produces only findings you would be embarrassed to spend a round on, that pass is **clean**.
- **When unsure whether something is real, it is not a finding.** Verify it concretely or leave it out. Genuine ambiguity can be raised as a question; uncertainty is not licence to report a maybe.

This does not soften anything above `[MEDIUM]`. Correctness bugs, security holes, data loss, broken builds, missing tests for real behaviour and explicit rule violations (docs drift excepted, as above) are **always** findings, however small the diff.

## Calibration: what counts as over-engineering

The mirror image of the materiality rule. This one says when there is genuinely too much machinery.

**Size the defence by the worst outcome it prevents, not by how well-reasoned it is.** Each piece of a defensive layer can be individually sensible and the layer still be disproportionate. Ask what actually happens if the guarded thing fails, then what the guard costs in code, tests, docs, coupling and process-lifetime state.

If the failure is invisible to the user, self-healing, or fixed by a reload, and the guard is hundreds of lines plus its own constants and tests, **the guard is the defect**.

The shapes to recognise:

- **Overkill.** Retry-budget schedulers (a `WeakMap` of budgets, LRU eviction constants, multi-condition guard chains) protecting a **sort order**. Process-wide degraded-window circuit breakers whose open state means "some rows sort slightly wrong for N seconds". Hand-rolled content digests whose only consumer is a cache key. Towers of interacting time-window constants plus the tests holding them consistent. Module-level never-cleared dedup sets and multi-function log-sentence builders for a degrade the user cannot see. Docs and test files existing only to explain the above.
- **Not overkill, always keep.** Anything guarding a real crash, a wrong value, lost money, or a cross-item blast radius. Validating third-party data before a call that throws synchronously is material when one bad entry in a batch would otherwise take every sibling in that batch down with it. So is one memo collapsing a per-request burst into a single upstream read, and one `console.warn` per source per read for a degrade that silently drops a whole source.
- **Cheaper equivalents beat clever ones.** Prefer a value already in hand (a `fetchedAtMs` stamp) over one you must compute and keep canonical (a digest). Prefer letting an existing mechanism do the work for free (identity in a query key) over a scheduler reimplementing it.
- **Coupling counts as cost.** A guard forcing the client to import a server constant is paying in architecture, not just lines.
- **When the fix is "cut", say what stays.** Never report a bare "this is over-engineered". Name the keep list, the cut list, and the cheap replacement for anything worth preserving.

**When in doubt, add it. Never cut on a hunch.** Both directions bind. In the code: if you are not confident a piece of machinery is disproportionate, it stays; only cut what you can describe as clearly outsized against a named, benign failure. Deleting working protective code you merely find inelegant is worse than leaving it. In this skill: when the user rules on a calibration and the implementing session is unsure whether it is worth recording here, it records it.

## Review workflow

**Always re-evaluate from scratch on every pass**, even if this branch has been reviewed before. Re-read the rules, re-derive the base branch, re-diff the full working tree, re-read every changed file in full, re-apply the whole checklist. Fixes routinely introduce new bugs, miss the original requirement, or touch files you have not seen. Treat every pass as the first review.

1. **Load the rules, not the task.** Read the root `AGENTS.md`, the nested `AGENTS.md` for the areas the change touches, and the skills those point at. These are the standards you enforce.
2. **Derive the base branch.** Never assume `main`. The `base-branch` rule has the order and the script.
3. **Take the full diff against `$BASE`.** Your scope is the **entire branch versus `$BASE`, including staged, unstaged and untracked changes, judged together as one combined change**.

   This is critical and easy to get wrong: **a slice is reviewed before it is committed, so most or all of the change lives as uncommitted working-tree edits and brand-new untracked files.** Some may be staged, because the user stages what they have hand-reviewed, but staging is the user's bookkeeping and means nothing to you.

   ```bash
   # Commits on the branch: context only. The real change is usually not here.
   git -C <worktree> log --oneline "$BASE"..HEAD

   # Full working-tree diff vs $BASE: committed + staged + unstaged, combined.
   # TWO-DOT, not three-dot, so uncommitted edits are included.
   git -C <worktree> diff --stat "$BASE" -- . ':(exclude)docs/agents'
   git -C <worktree> diff "$BASE" -- . ':(exclude)docs/agents'

   # Untracked files: `git diff` does not show them.
   git -C <worktree> status --short -- . ':(exclude)docs/agents'
   git -C <worktree> ls-files --others --exclude-standard -- . ':(exclude)docs/agents'
   ```

   **Do not split the diff by staging state.** You never need `git diff --cached`. The two-dot diff already contains both, and running the split views only tempts you to treat the staged half as pre-approved.

   Then **read every untracked file in full**. Uncommitted and untracked work is the change, never an afterthought.

   **Sanity-check before reviewing.** If the diff contains files or commits belonging to several unrelated changes, you almost certainly resolved the wrong base and are seeing the parent branch's work.

4. **Read every changed file in full.** Not just the hunks. Diffs hide context; the surrounding function, the other call sites and the adjacent tests often reveal what the hunk does not.
5. **Apply the checklist** in `general-review`, or your lens. Your job is to find what the implementer missed, not to confirm that obvious things work. Every candidate clears the materiality bar first.
6. **The general reviewer runs the gate only if step 5 produced zero findings.**
7. **Write findings.** Priority, location (`file:line`), what is wrong, why it matters, proposed fix.
8. **Return the review as your final message**, in the format of `findings-format` and with nothing around it.

## The rule files

- `base-branch` - how `$BASE` is resolved, with the script, and what a stacked base means
- `findings-format` - the review's format, the priority levels and the rules for a finding
- `general-review` - for the `reviewer` only: the checklist, when to run or cite the gate, and the built-in review command
