---
title: Acting on a round's findings
tags: review, findings, follow-ups, fixes
---

## Acting on a round's findings

### Check each finding first

**A finding is a claim until you have checked it.** Before changing anything, take each one and try to show it is wrong: open the lines it cites, find the caller, the input or the state it says exists, and follow the steps it describes. Reviewers produce plausible findings about correct code, and the more they are asked to explain and propose fixes, the more of them they produce.

**Prove it with a test that fails.** For a finding about what the code does, write the test that shows the fault and watch it fail before you touch the code under test.

- A test that passes means the finding is refuted or the test is wrong. Decide which before going on.
- The test stays. The fix is done when it passes, and from then on it runs in the gate, so a later fix cannot quietly undo this one.
- A race gets a test that makes the two calls at the same moment, repeated enough times to show it.
- Where no test can reach the fault, such as a config value, a document, a written rule or something only the rendered page shows, confirm it by reading, and say in the report why it has no test.

Each finding ends up as one of:

- **Confirmed.** The test fails, or you found the case in the code where no test can reach. It is then sorted as material, a follow-up or listed, below.
- **Refuted.** The cited case cannot happen, and you can say why in a line. It is not fixed. It goes in the final report with that line.
- **Unclear.** You cannot confirm or refute it. Raise it with the user in the report. Do not fix on a maybe.

A refuted finding that a later, independent reviewer raises again goes to the user with both readings, as under "The cases that stop for the user". Two readers with no knowledge of each other reached it, so your refutation is no longer enough to close it.

### Fix what is material

**A confirmed finding is material when a person is harmed on a path they really take.** Judge it by what happens, never by the label the reviewer gave it:

- a user gets a wrong result, loses data, or cannot do what the feature is for, by mouse, keyboard or screen reader
- someone can read or change what they should not
- a crash or an error page in normal use
- a public page a crawler cannot read
- behaviour that departs from the spec or the decision record
- a broken build, a type error or a failing test, and real behaviour with no test
- a violation of a written project rule

**An edge case is not material. It is a follow-up.** A fault that needs unusual timing, a hostile or malformed request, or a state normal use does not reach, and whose only harm is an error response, a log line or a used-up quota. So is a kind of input or path that a material finding showed to be exposed beyond the one reported case. The odds stop mattering when the harm is lasting: stored data lost or wrong, money moved, or someone reading or changing what they should not is material however rare.

**Docs that drifted from the code are a follow-up, not material**, although a written rule says docs follow the code: a skill catalogue line, an `AGENTS.md` sentence or a comment that no longer matches what the code does. They are fixed in the follow-up pass and read by the fix check, without reopening a reader. Two kinds stay material, because a person acts on them: a claim in the security model (`SECURITY_MODEL.md`) that is now false, and a spec criterion whose behaviour changed. A "Proved by" title that names no test (`pnpm validate:proofs`) and a package export no catalogue lists, for a registered package or one under a `catalogueRoots` root (`pnpm validate:agents`), fail the gate before any reader runs.

A confirmed finding is therefore one of three things:

- **Material.** Fixed in the round that found it.
- **A follow-up.** A real, lesser bug. Written down when found, with the reader's scenario, and fixed in the follow-up pass below. It does not start a round or keep a reader open.
- **Listed.** Not a bug: readability, naming, structure, "could be simpler", a performance suggestion with no measurement. It goes in the final report for the user and is not fixed in the loop.

Keep the follow-ups in the progress file (`docs/agents/progress/<id>.md`) or, under `.agents/skills/agent-orchestration/SKILL.md`, in the milestone's task file, so a session that picks the work up still has them. A reviewer's "Follow-ups" lines go through the same check as its findings before joining the list. One that describes a real fault in code this change wrote is a follow-up. One about code the change did not write, or work that belongs to another branch, goes in the final report for the user to schedule.

### A test that fails for a reason outside the change

When the gate or a round check fails on a test the change did not touch, read the failure before rerunning anything. If it is a race or a timing margin in the test or its harness (the cause named, not guessed), fix the test so it no longer depends on timing, and prove it by running that package's tests several times. Then run that package's lint and typecheck, since the earlier commands read the old test, and rerun only the failed command and the ones after it. When that command is a browser suite, rerun only the specs that failed, never the suite (`round-check`, "The full run"). Note the flaky test and its fix in the progress file, or in the final report when there is none. A failure you cannot explain is treated as a real one.

### The follow-up pass

Material bugs come first, so follow-ups wait. **When every reader is closed and follow-ups are open, fix them all before the next round**, as one batch, by the same rules as any fix: a failing test first where a test can reach it, the smallest change that passes it, and the fix check on the batch.

- A follow-up that would take a design of its own, such as closing a whole kind of input, is built as planned work: a slice of this task, or a task in the plan that blocks the milestone's end.
- **A follow-up whose fix would change a shared component's behaviour or public API** (a primitive in the UI package, a shared hook or helper that other features use) is not fixed in the loop. It goes to the later list with the reader's scenario, not into a task of its own now: the map's "Not yet specified" under `.agents/skills/agent-orchestration/SKILL.md`, or otherwise a line in the final report for the user to schedule. It becomes a task later, with its own intake and loop, and it no longer holds this loop open. The exception is a follow-up that is a real fault in what the component does, such as a wrong value, lost input or a control a keyboard cannot reach in an edge case, rather than a change to how a working component looks or behaves: that one is fixed here like any other follow-up. One such fix to a shared combobox once set off four more rounds.
- A pass that changes code reopens the readers of the areas it touched, and they read the batch with everything else in their area. Whatever they find is sorted the same way. A batch that changed only prose, comments or catalogue lines is read by the fix check and reopens no reader, unless it corrects a false security-model claim or a changed spec criterion, which reopen the readers of that area like any material fix.
- A follow-up the user has said to leave is moved to the report and closed.

Never add an abstraction, a config option, a guard for a state that cannot occur or a test for an impossible case because a finding asked for it. The over-engineering calibration in `agent-code-review` binds the fix as well as the finding.

A question from the reviewer is not a finding either: answer it in the report, or make the code clearer if the question shows it is hard to read.

### Fix without adding a bug

A fix is new code written late and in a hurry, and in practice later rounds find most of their faults in earlier fixes. Beside its proving test, three things keep a fix from costing a round:

- **A fix stays the size of its finding, and covers its class.** Change what the finding's case needs and nothing beside it. Do not widen it to every input or path of the same kind that shows no fault: each added line is unread code for the next round to fault. But every other instance of the same fault in the change, found by the search in "Have the fixes read" and confirmed in the code, is fixed with the first, since otherwise a reader finds them one a round.
- **A fix updates what it made false.** Reread the whole comment or sentence around each edit, and grep for the claim the fix changed, as `agent-task-workflow` says under "Update the text your change made false". Stale text left by fixes was the largest share of late-round findings.
- **The fixes are read before the next round**, as below.

### Have the fixes read

1. **Fix by class, not by instance.** For each confirmed finding, name the pattern behind it (disabling the focused control during a request, a stale test title cited in a spec, Enter submitting a form through a widget) and search the whole change for it, with grep and by reading the changed files of the same kind. Confirm each hit in the code and fix every confirmed instance with the first. Where an automatic check could catch the class, add it with the fix: a lint rule, a validator, a test helper every test of that kind calls. The focus helper in `testing`, the proof check in `specs` and the catalogue check in `ci-workflows` came from faults that kept returning.
2. Make the round's fixes, and keep a list of the lines you changed, as `file:start-end`. After each fix, run its proving test and the typecheck and tests of the packages it touched. Not the round check: the code will change again before the next round.
3. Rerun `/code-review high --fix` and `/simplify` only if the fixes were substantial: new logic, a changed approach, more than a few lines per finding.
4. **Spawn a fresh `lens-reviewer` with the `fix-check` lens and that list of lines.** It reads the fixes alone. Check its findings like any others, fix the material ones the same way, and run the fix check once more on the new lines. Twice per round at most.
5. **When nothing is left to change, run the round check from the top.** If a command fails, fix the cause and rerun it from the top, except as under "A test that fails for a reason outside the change". This is the check the next round starts from, so make no edit after it.
6. Start the next round, with a fresh subagent for each reader still open or reopened.

The fix check does not replace the next round. It reads only the fixes, and the next round's open readers read their whole area with the fixes in it. The follow-up pass ends the same way: the batch, its targeted tests, the fix check, then the round check.

### The cases that stop for the user

Two things no further round can settle, and one decision that was never the agent's. Stop and ask the user when one holds:

- **The same finding comes back in two rounds running**, whether you fixed it each time or refuted it.
- **Two findings contradict each other**, so fixing one reintroduces the other.
- **`spec-conformance` finds a decision the record never made**, or a record line the code cannot satisfy. That is the user's decision, as in `.agents/skills/agent-intake/SKILL.md`. Ask it, add the answer to the record, and continue.

Lay out both sides: the finding as written, what you did or why you disagree, and the choice to make. Everything else about the change keeps going through the loop while that one question is open.

**When the user has said to run without them, the first two cases do not wait.** When the same finding comes back two rounds running, or two findings contradict, take the closest reading, log it in `docs/specs/open-questions.md` with both sides, and record it in the report to the user. That settles the finding for this loop: it no longer keeps a reader open, and the change is committed when the loop otherwise ends. A critical security or data-loss finding still halts that change, uncommitted, and independent work carries on.
