---
name: agent-review-loop
description: >-
  The review loop that ends every implementation task: size the review to the
  change, spawn a fresh reviewer and the lens reviewers it needs, prove each
  finding before acting on it, fix every material one first and the lesser
  ones after, have the fixes read, rerun only the readers and checks a fix affects,
  and end when every reader is clean and no follow-up is open. Read after the
  round check is green on any task that changed a file, and before telling the user
  the task is finished. Covers the three sizes of review, what a reviewer may
  be told, what counts as material, how a fix is kept from adding a bug, and
  the cases that stop for the user.
---

# The review loop

The implementing session drives this loop at the end of every task, and of each slice of a sliced one, after the self-review and a green round check (`.agents/skills/agent-task-workflow/SKILL.md`). The user does not have to ask for it.

In short:

- **Size the review to the change.** A small, low-risk change gets one reviewer and one round. Lenses run only on their triggers.
- **Tell a reviewer nothing about the task.**
- **Prove a finding before acting on it**, with a test that fails where a test can reach it. A reviewer asked for problems finds some whether or not they exist.
- **Fix every material finding first.** Material means a person is harmed on a path they really take. A lesser bug, such as an edge case, is a follow-up: fixed too, but after the material ones, and before the task closes.
- **A fix stays the size of its finding, and is read before the next round.**
- **A reader that comes back clean is not run again** unless a later fix touches its area. `blast-radius` reads every fix.
- **A check after a fix runs only what the fix affects.** The whole browser suite is not part of any loop (`round-check`, "The full run").
- **The loop ends when every reader's latest read is clean and no follow-up is open**, and not before.

How a review is done is in `.agents/skills/agent-code-review/SKILL.md`. The reviewer follows it. The lenses are in `.agents/skills/agent-review-lenses/SKILL.md`. This skill is what the implementing session does around both.

Git rules are in `.agents/skills/agent-git-policy/SKILL.md`.

## Size the loop to the change

A review costs a subagent per reader per round, and a reviewer told to look will report something. More review than the change warrants costs money and makes the code worse, since each invented finding becomes an unneeded guard or abstraction. Pick the size from the finished diff, and say which you picked in the final report.

| Size     | When                                                                                                                                                                                                             | What runs                                                                                                                           |
| -------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Light    | A small diff with no lens trigger: no entry point, no stored data, no auth, no schema, no shared export, nothing a browser renders differently but the wording of an existing string. A rename, a contained fix. | The round check and one `reviewer`. One round. Its correctness findings are fixed and the round check rerun, with no second review. |
| Standard | Everything else.                                                                                                                                                                                                 | The `reviewer`, the lenses whose triggers match, and the `app-inspector` when something renders.                                    |
| Full     | The diff touches sign-in or permissions, money, a write or delete of stored user data, a migration, or personal data.                                                                                            | As standard, and `worst-case` and `security-review` always run.                                                                     |

When unsure between two sizes, take the larger. Never pick light to finish sooner.

### A limit on what one reader is given

A reader misses more as the diff grows. **When the change is over about 1,000 added and changed lines, or 40 files**, leaving out lockfiles, generated files and `docs/agents/`, do not hand it to one reader whole. The number is a working limit, not a measured one: lower it for a project where reviews are missing things.

- **Cut the change into areas** a reader can hold, by directory or package, each under the limit. Every changed file belongs to exactly one area.
- **Spawn one `reviewer` per area**, with a `Paths:` sentence added to its message. It reviews those paths in full and reads the rest of the branch only as context.
- **Run a lens once per area its trigger is in**, with the same sentence.
- **`blast-radius` always runs, over the whole change**, since what crosses areas is what a reader of one area cannot see.
- No area's reader runs the gate or the round check, and each says so on its gate line. The round check you ran before the round covers them, since nothing edits the code while they read.

Better still, do not arrive here: `.agents/skills/agent-task-workflow/SKILL.md` slices a large task, and a slice that would pass the limit is cut again.

## One round

**Each round starts from a green check run after your last edit.** Read these two before the first round:

- `round-check` - what the round check, the branch check and the rare full run cover, when each runs, and the fingerprint
- `watching-readers` - the timer beside every reader, and what to do when it fires

The first round starts from the round check after the self-review, a milestone's merge review from the branch check just before it, and each later round from the check that ends the reading of the fixes (`after-findings`). Record the fingerprint right after it. Nothing edits the worktree while the readers run, so that check still holds when they finish.

1. **Pick the lenses.** Before the first round, match the finished diff against the trigger table in `agent-review-lenses`, and add any lens the decision record lists under Risks.
2. **When the change touches anything a browser renders** (a component, a page, a stylesheet, metadata, a route), **run the `app-inspector` first, alone.** Start the dev server (`.agents/skills/agent-app-check/SKILL.md`), spawn one fresh `app-inspector` with the base URL and the routes to open and nothing else, wait for it to return before step 3, and stop the server when it returns. It checks the rendered interface, accessibility, and what a crawler receives, and on a form or interactive screen it runs the whole standing checklist in `agent-app-check` from its first round. The server must be down before the next step, because the reviewer may run the round check in the same worktree and a build or an end-to-end run collides with a live dev server. A project with an inspector's ground (`agent-app-check`, "The inspector's ground") brings that up instead: it serves a copy of a production build, so it is the one server that may stay up while a reader runs the round check, and it is brought up before the round, never during a gate or round check.
3. **Spawn a fresh `reviewer` subagent, and for a standard or full review one fresh `lens-reviewer` per lens still open, in a single message,** so they run in parallel. Use the Agent tool with `subagent_type` set to `reviewer` or `lens-reviewer`. The reviewer's message carries the `Round check:` line beside the worktree path and the scope. Their definitions are in `.claude/agents/`.
4. **Read what each returns.** Either findings in the format from `agent-code-review`, or an explicit clean pass. The reviewer's clean pass names the base, what was compared and each gate command's result, from the run it cited or its own, or, for a change read by area, that it ran no gate. A cited fingerprint must be the one you gave. A lens's names what it traced.
5. **Check and sort the findings** as `after-findings` says. If any is material, fix those and have the fixes read, which ends with the round check, then start the next round.
6. **A reader's read is clean when it returned no confirmed material finding.** That holds when everything it returned was refuted, listed or a follow-up. A clean reader is closed. The loop's next round runs only the readers still open or reopened.

**Every reader, area reviewer, lens and inspector alike, is open until it returns a clean read, then closed.** It reopens only when a later fix changes code in its area: an area reviewer when the fix touches its paths, a lens when the fix touches code under its trigger, the inspector when the fix changes what a browser renders, and `spec-conformance` on any fix that changes behaviour. **`blast-radius` runs on every round that follows a code fix**, given the fix's changed lines under `Lines:`, since a fix in one area can break a consumer in an area whose reader is closed. A reopened reader reads its whole area again, not only the fix.

**Keep the inspector's ground ready for the whole task.** Seed its data, and keep one signed-in session and its test records in the local database across rounds. Tell each new inspector what is already there, so it does not rebuild it. After its first clean round, give a later inspector only the routes whose code changed since the last one read them. The inspector is often the slowest reader, and most of its time goes on setup. Where the project has an inspector's ground, bring it up before each round that has an inspector (it rebuilds only what the fixes changed), give the inspector its base URL, and take it down when the loop ends.

If the inspector cannot run, because the session has no browser tool or the server will not start, say so in the final report and name the rendered checks that were therefore not made. Do not count it as a pass.

If the session has no `reviewer`, `lens-reviewer` or `app-inspector` subagent, stop and tell the user. `pnpm agents:link` creates the links in `.claude/agents/`. Do not review the change yourself as a substitute: you already know what it is for.

## What the reviewer is told

The delegation message holds the worktree path, the base branch when the user named it or you created the branch from it, and the result of the check the round started from. Nothing else.

```text
Review the current branch in the worktree at <absolute path>. Base branch: <base>.
Round check: green at <fingerprint>. <each command and its result>; e2e: <spec files> in <browser project>; integration: <database version>.
```

Leave the base sentence out when you do not know it. The reviewer resolves it. For a change read by area, add `Paths: <directories>.` and leave the round check line out, since a reader of an area runs no gate. The round check line is command output, never a word about what the change is for.

A lens reviewer gets the same message without the round check line, plus what `agent-review-lenses`, "What a lens reviewer is told", adds.

- **Never the task.** Not the user's request, not the issue, not what the change is for. The decision record's path goes to `spec-conformance` and to no one else.
- **Never your summary of the change**, and never a list of files to look at. A `Paths:` or a `Lines:` says where to read, never what to find.
- **Never the previous round's findings**, and never "these are fixed now".

The zero-context rule in `agent-code-review` depends on this. A subagent starts with a fresh context and sees only the delegation message, so the message is the one place task context can leak in. A reviewer told what the change is for confirms it.

**A fresh subagent every round, never a continued one.** A reviewer that remembers its last list checks the list. A new one reads its whole area again, which is how a bug introduced by a fix gets caught.

## Acting on a round's findings

**Read `after-findings` when a round returns its first finding or follow-up, before changing any code, or when a check fails on a test the change did not touch.** A round where every reader is clean needs none of it.

- `after-findings` - proving a finding, what is material, a follow-up or listed, the follow-up pass, fixing without adding a bug, having the fixes read, a flaky test outside the change, and the cases that stop for the user

In short: a finding is a claim until a failing test or the code proves it. Material findings are fixed first, by class and no wider than the fault. The `fix-check` lens reads the fixes, the round check runs again, and then the next round starts. Two readers contradicting each other, the same finding twice running, or a decision the record never made goes to the user.

## When the loop ends

**The loop ends when every reader is closed, no follow-up is open, and the round check is green.** There is no round limit: a loop is kept short by the bar for material and by fixes that add no faults, not by stopping it. Run that check after the last fix, before the commit and before telling the user the task is finished. For a task outside any milestone it is the branch check (`round-check`). A failure in that check that is a real fault in the change is a material finding: fix it, have it read, and run another round over the areas it touched. A light review is one round by definition: its material findings and its follow-ups are fixed and the same check rerun, with no second review.

- **The bar does not move.** Never lower it to finish, never raise a follow-up to material to look thorough, and never call a follow-up "listed" to avoid fixing it.
- **A clean pass covers the code as reviewed.** If you edit product code after it, that code is unreviewed, and the readers of its area reopen.

## Standards

- **Every round re-derives the base branch.** A branch can be rebased onto a different parent between rounds. Pass a base only when the user named it or you created the branch from it, and pass `HEAD` in a slice's loop, whose change is the uncommitted diff.
- **One loop per change.** Each slice of a sliced task (`.agents/skills/agent-task-workflow/SKILL.md`) and each build task of a milestone (`.agents/skills/agent-orchestration/SKILL.md`) has its own loop, its own round count and its own end, before its commit, over the uncommitted diff against `HEAD`. The whole branch then gets one more loop of its own against its base, and `spec-conformance` runs only there. A task with no slices has one loop. Never merge several loops into one, including when reopening earlier ones: a change whose loop has ended is finished and reported, and is not held back by another that has not.
- **Every read is from scratch.** A reader that runs again does not confirm the last list was addressed. Fixes introduce new bugs and re-break things an earlier round cleared.
- **Count the rounds and the findings**: material and fixed, follow-ups fixed, listed, refuted, unclear, and how many of the material ones were in a previous fix's code. `.agents/skills/agent-task-workflow/SKILL.md` says how they are reported, and those counts are how anyone can tell whether the review is earning its cost.
