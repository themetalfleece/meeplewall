---
name: agent-task-workflow
description: >-
  The task lifecycle for the implementing Claude Code session: intake, worktree
  setup, bootstrap, tracking, writing down what you learned, the running-app
  check, self-review, the gate, the review loop, and the report to the user. Read at the start of every
  implementation task, before creating a branch or worktree, and before telling
  the user a task is finished. Covers the resume-first decision tree, why env
  files come from the canonical checkout, and what the final report must name.
---

# Task workflow

The lifecycle for the implementing session, which is the main Claude Code session the user types in: intake, worktree, implement, running-app check, self-review, gate, review loop, report.

Git rules are in `.agents/skills/agent-git-policy/SKILL.md`. The question phase is in `.agents/skills/agent-intake/SKILL.md`. The review loop is in `.agents/skills/agent-review-loop/SKILL.md`.

The user decides when a task is finished, and when anything is staged, committed or merged.

## In short

If a long session has dropped the rest of this skill, these still hold. Reread the skill when you reach a step.

1. **Ask before building.** Read the code and `docs/specs/`, run the intake, and edit nothing until the user has seen the decision record.
2. **Write it down first.** Save the record to `docs/agents/decisions/` and the decisions to the specs, then tests, then code.
3. **Work in the task's worktree. Never stage, commit or push unless the user asked for it.**
4. **Slice anything large**, and keep `docs/agents/progress/<id>.md` current.
5. **Open the change in the running app** before calling it done.
6. **Finish in order**: self-review, the round check from the top, then the review loop, sized to the change, until it ends.
7. **In supervised mode, read each implementer's diff yourself, and never let one guess a decision.**
8. **Report what is true**: what changed, what was checked and what was not, findings fixed and not fixed, where the record is.
9. **A correction from the user goes into the skills and into `docs/agents/feedback.md`.**

## Intake

The task is the user's request in the session. Read it carefully before starting. Prefer simple solutions.

**A question is not a change request.** If the user asks something, answer it. Do not also ship the unrelated fix the question surfaced.

**A follow-up to a change shares its branch and worktree.** When the user asks for more work on a change that already has a worktree, continue there, so related work lands on one branch. That is Case 1 below.

**A request that is only an issue-tracker URL** goes through `.agents/skills/agent-issue-tracker-sync/SKILL.md` first, before any worktree setup.

**Every change request then goes through `.agents/skills/agent-intake/SKILL.md`, before any worktree setup.** It reads the code the task touches, asks the user every decision the task holds, and writes a decision record. No worktree and no edit until the user has seen it, except to reproduce a reported bug.

**The specs in `docs/specs/` and the tests are the source of truth**, not the conversation. `.agents/skills/specs/SKILL.md` has the order: spec, then tests, then code.

**A new project, or a repository with no `.agents`,** starts with `.agents/skills/agent-project-setup/SKILL.md`. A repository with the tree and no `docs/specs` is handled in `agent-intake`.

## Worktree setup

Every task gets its own worktree and branch, named for the task's `<id>`, beside the repository at `<parent-of-repo>/<repo-basename>-worktrees/<id>`. Do all reads and edits there. If the user says to work in the current checkout, do that and skip the setup.

**Read `worktree-setup` before the first git command of a task.** It has the probe, the three cases (resume an existing worktree, attach to an existing branch, or fetch and branch fresh), the Node version rule, and the bootstrap for a fresh worktree. Never delete a worktree, and never check out or pull in the canonical checkout.

- `worktree-setup` - the probe, the three cases, the `.nvmrc` Node, env files and install for a fresh worktree

## Slice a large task

Work that is more than one reviewable change, such as a product spec or a feature with open decisions and many criteria, is not a task: it goes through `.agents/skills/agent-orchestration/SKILL.md`, which cuts it into milestones, and each milestone comes back here as one task. This section is for a single task that is large.

A change is reviewed well when a reader can hold all of it. **When the confirmed record holds more than a handful of criteria, or the work will outlive one session, cut it into slices before building.**

- A slice is the thinnest piece that works end to end and can be checked alone: one criterion or a few, through every layer they need. A slice that would pass the reader limit in `.agents/skills/agent-review-loop/SKILL.md`, about 1,000 changed lines, is cut again.
- Order them so the first proves the riskiest assumption.
- **Keep chores out of a feature's change.** A skills sync, a dependency bump or a repo-wide lint rewrite is its own change, reviewed and committed before or after the feature, never inside its diff: every reader of every round would read it again.
- Build one slice with its tests, open it in the running app, and run the tests and the typecheck for what it touched before starting the next. The round check runs once the slice is built, just before its review loop.
- **Each slice has its own review loop before its commit**, over the uncommitted diff against `HEAD` (the reviewers are given `HEAD` as the base), sized to the slice. When that loop has ended the user commits it, or this session does under standing approval (`agent-git-policy`), and the next slice starts after that commit, so each loop reads one slice. `spec-conformance` does not run on a slice: it checks the whole record, so on a half-built task it reports the unbuilt half as missing.
- **The review of the whole branch against its base is one more loop of its own**, after the last slice is committed, and `spec-conformance` runs in it.
- Tell the user the slices when you show the record. The order is theirs to change.

**Keep a progress file at `docs/agents/progress/<id>.md`** for any sliced task: the slices in order, each one's state (not started, built, reviewed, committed), what the next step is, and anything a session picking this up cold must know that the record and the specs do not say. Update it when a slice changes state, before ending a turn. Delete it in the task's last change, once every slice is reviewed.

**A session that opens a worktree with a progress file reads it, the decision record in `docs/agents/decisions/` and the specs before anything else**, and continues from the next step. It does not re-ask what the record already decided.

## While implementing

- Always include tests for new functionality. See `.agents/skills/testing/SKILL.md`.
- **Read the skill for each area you touch, before you edit.** The root `AGENTS.md` index lists them by kind of work. Four are easy to skip because nothing fails at once: reproduce a bug before fixing it (`.agents/skills/debugging/SKILL.md`), fill the security proof table for every entry point as you write it (`.agents/skills/security/SKILL.md`), write a vendor's skill before the first code that calls it (`.agents/skills/agent-vendor-skills/SKILL.md`), and give every new spec criterion a test the spec names (`.agents/skills/specs/SKILL.md`).
- **An interface task reads `ui-design`, `ui-emil` and `ui-primitives`**, and the brand record. `ui-emil` says whether this checkout has Emil's paid skills, and which one or two the task needs.
- **An interface with no chosen direction gets one before it is built.** When the task sets a new visual direction and the brand record does not settle it, follow `.agents/skills/ui-design/SKILL.md`, "Choosing a direction": options to compare when the user wants them, the pick written to the brand record, then the tokens. Build the screens only after the pick. Whether to show options, and how many, was asked at intake.
- **Settle the analytics before you call the change done**, in this change, for any code you touched and not only feature work. `.agents/skills/analytics/SKILL.md` has the rules. If the honest answer is that it needs none, say so in the final report.
- **Update the text your change made false, in this change.** Before the self-review, list what the change altered: each name, and each behaviour, limit, method, log level, contract field and test title. Grep the whole tree for the old name and for the old claim in words ("no upper limit", "only for signed-in requests", "an upcoming occurrence"), markdown included, and fix every hit:
  - comments and TSDoc in the files you edited, and in the callers of what you changed;
  - skills, `AGENTS.md`, READMEs and catalogue entries;
  - the specs' criteria, rules and "Proved by" rows, `docs/specs/open-questions.md`, `SECURITY_MODEL.md` and the decision record.

  Most stale text in review comes from a changed behaviour under an unchanged name, which a grep for names alone never finds. Do the same after every review fix. A validation script can tell that a catalogue entry is missing. It cannot tell that a description has gone stale.

- **Apply the review lenses while you build, not after.** For each lens whose trigger in `.agents/skills/agent-review-lenses/SKILL.md` your change matches, read its rule file before writing that part and build to it. The checks that most often came back from review as findings were all in a lens file the implementer had not read:
  - "Break an assumption" and "Build a cascade" in `worst-case`, for every job, send, retry or network call;
  - "Entry points run more than once" and "Read, then write" in `server-concurrency`;
  - the consumer search in `blast-radius`;
  - the states in `interface-review`, and the generated-looking defaults in `.agents/skills/ui-review/SKILL.md`, which that lens applies to the diff;
  - the inventory questions in `privacy-review`.

  The reviewers still run the lenses. They should find that the work is already done.

- **Run every command you document.** A command added or changed in a runbook, README, compose file, `.env.example` or deploy doc is run as written, from a clean state, before review. One that cannot run here, such as a restore on a production host, is marked untested in the doc.
- Follow existing patterns. Keep the change focused: one logical change per task.
- Document non-obvious decisions in a comment, in product terms. Never reference the user, a reviewer, a task or an issue ID. See `.agents/skills/writing-style/SKILL.md`.
- **Open a rendered change at the hard settings before you call it built**: 320 px wide, 200% text size, dark mode, forced colours, and by keyboard alone. Fix what breaks, and say which routes you opened at which settings.
- Save work frequently as working-tree modifications.

## Write down what you learned

**If the task taught you something that is not already in these files, write it down before you report.** The trigger is anything you did not know at the start: a correction from the user, a convention someone told you, a gotcha that cost you an hour, an API behaving unlike its docs, a command that turned out to be the wrong one.

**In a project, a change to anything under `.agents/` is also logged in `.agents/LOCAL.md`** with its reason and whether upstream should have it (`.agents/skills/agent-tree-sync/SKILL.md`). The gate fails without it.

Where it goes:

| What you learned                                           | Where                                   |
| ---------------------------------------------------------- | --------------------------------------- |
| A rule for one area                                        | that area's skill                       |
| A rule that holds everywhere and is visible in a diff      | the root `AGENTS.md`, budget permitting |
| A rule for one workspace                                   | that workspace's nested `AGENTS.md`     |
| Something about how to operate here, not how to write code | an `agent-` skill                       |
| A fact about a library or service, not about this project  | the skill for the area that touches it  |

`.agents/README.md` has the mechanics. Name what you added in the final report, so the user can see the rule and not just the code.

A correction from the user is the strongest signal of all: it means the written rules let you get it wrong. Fix the rules, not just the code.

### The feedback log

**Every time the user corrects you, overrules a recommendation, or asks something the skills should have had you ask, add an entry to `docs/agents/feedback.md`.** Quote their words. Say what prompted them, what gap it shows, what you changed in response, and whether it holds for this project only or for the stack. The template is `.agents/templates/docs/agents/feedback.md`.

The entry is written even when you also fixed the skill, and even when you changed nothing. The skill edit records the conclusion. The log keeps the evidence, so `.agents/skills/agent-skill-maintenance/SKILL.md` can later see a pattern across several entries that no single one shows.

Note it when the thing happens, while the user's words are in front of you, and write it to the log as soon as the worktree exists. Before then nothing in the repository may change. The log lives in `docs/agents/`, which reviewers do not read.

## Finishing: self-review, gate, review loop

Run these **only after every code change of the task, or of the slice, is finished**, not incrementally on a half-finished change, and always in this order. Every task that changed a file goes through all of them, except where a step says it does not apply. The user does not have to ask for them.

### Check the running app first

Before the self-review, open what you changed in a running app: `.agents/skills/agent-app-check/SKILL.md`. For an interface change, go through `.agents/skills/ui-review/SKILL.md`, the code part over the files you changed and the rendered part in the app, and fix what it finds. A change with nothing to observe in a running app skips this, and the report says so.

### Self-review

Run both commands on every task, in the worktree, once the implementation is complete and before the gate:

1. `/code-review high --fix` finds correctness bugs and applies the fixes. Use a higher level for a broad or risky change.
2. `/simplify` then cleans up what is left: reuse, simplification, efficiency.
3. Read what each one changed. They edit your worktree, so their edits are yours to answer for: revert one that changes intended behaviour, and finish one that was skipped as too large if it is still right.

Anything these two steps would have fixed comes back from the reviewer as a finding and costs a round. Which flags are never used, and why, is in `.agents/skills/agent-code-review/SKILL.md` in its `general-review` rule.

### The gate

The gate is the list of commands in the project's root `AGENTS.md`. Run them in the worktree, on the `.nvmrc` Node, in the order given there. **Never pipe a gate command** into `tail` or `grep`: the pipe's exit code hides a failure. Write the output to a file and read that.

Here, as the last step before the review loop, run it as the **round check**. `.agents/skills/agent-review-loop/SKILL.md`, its `round-check` rule, says what that leaves out, what a finished branch adds, when the rare full run is due, and how to record the fingerprint. While code is still changing, run only the tests and the typecheck for what you touched. The self-review commands change code, so a check that passed before them proves nothing.

If a script does not exist, do not invent or skip it. Stop, name the missing script to the user, and ask which command to run. A missing script is a blocker, not a pass.

### The review loop

**When the round check is green, run the loop in `.agents/skills/agent-review-loop/SKILL.md`.** It says who reads the change, how each finding is proved, and when the loop ends.

Your own self-review does not replace it: you know what the change is meant to do, so you read it as correct. The task is not finished, and you do not tell the user it is, until the loop has ended.

## Supervised mode

By default the session the user types in does the engineering itself. **In supervised mode it delegates the engineering and keeps the judgement.** Use it when the user asks for it, or when the project's root `AGENTS.md` says tasks run supervised. Never switch into it unasked.

The supervising session still does everything in this skill that involves the user or a verdict: intake, the decision record, the specs, the worktree, the running-app check, the self-review, the gate, the review loop and the report. What changes is who writes the code.

1. **Cut the confirmed record into slices**, as under "Slice a large task", and name the files each may touch. Two slices running at once never share a file.
2. **Spawn an `implementer` subagent per slice.** Give it the worktree path, the decision record's path, the spec files, the slice, its files, and how done is checked. It knows nothing else, so the brief and those files must be enough. Slices that depend on each other run in order. Independent ones may run in parallel in one message.
3. **Read what each one changed, not only what it reported.** Diff the files. A report is the implementer's account, not evidence.
4. **A question an implementer returns is yours to settle from the record, or the user's.** Never let one guess, and never guess for it.
5. **The supervising session does what crosses slices**: the analytics check, the progress file, and a final grep for stale text across the whole change. Each implementer still updates the text its own slice made false, "Proved by" rows included, since it alone knows which claims it changed.
6. **Each slice finishes as usual once it is in**, from the running-app check on, through its own review loop to its commit. Findings from a loop go back to an implementer as a fix inside that loop, or you fix a small one yourself. After the last slice, the whole branch gets its own loop.

The `implementer` definition sets the model it runs on. The supervising session runs on whatever model the user chose for the session. Reviewers inherit the supervising session's model, so the strongest model does the judging.

## Report to the user

When the loop has ended:

1. Leave the git state exactly as you found it.
2. Tell the user what changed, why, and where to look: the worktree path, the branch name, the base branch, and the file paths.
3. Give the gate results, with each command's pass or fail status, and say whether the self-review commands ran.
4. Give the size of review chosen, how many rounds ran, which lenses ran or why none did, and the count of findings fixed, follow-ups fixed, listed, refuted and unclear. List every finding you did not fix, with your reason, for the user to rule on. If the loop stopped for the user on a finding, open with that. If it settled one with the closest reading because the user was away, open with that too, and name its entry in `docs/specs/open-questions.md`.
5. Give the decision record's path, or say intake found nothing to decide, and list every default you took after the user saw the record.
6. List the routes you opened in the running app and what you checked on each, or say the check was not run and why.
7. Include the security proof table when the change added or touched an entry point.
8. Name the spec files you changed, and any criterion left unproved.
9. Name the feedback-log entries you added.
10. Where the session reports them, give the tokens or cost the task used, and how much of it the review loop was.

**Name every new file explicitly.** It stays untracked and is easy to miss.

The report also names any rule you wrote down, and states the analytics outcome, including "none needed".

If the user asks for changes afterwards, make them in the same worktree, then run the self-review, the gate and the review loop again before reporting. The follow-up is a new change with its own size and its own loop.
