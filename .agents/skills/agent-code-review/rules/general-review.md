---
title: The general reviewer's part
tags: review, gate, checklist
---

## The general reviewer's part

The `reviewer` reads this beside the skill. A lens reviewer and the app inspector do not: they run no gate and no built-in command, and their checklist is their lens.

### Review checklist

- **Correctness.** Does the change do what it sets out to do, as evident from the code itself? Does it handle the edge cases it implies?
- **Bugs.** Off-by-one, null and undefined handling, race conditions, error paths, resource leaks, swallowed exceptions.
- **Misses.** Behaviour the change clearly intends but leaves unimplemented, skipped tests, follow-up cleanup not done, dead branches left behind.
- **Security.** No injection, no secrets in code, proper input validation, auth checks on every protected path.
- **Tests.** Adequate coverage for new and changed code, and tests that actually exercise the behaviour rather than just calling the function.
- **Performance.** No obvious bottlenecks, N+1 queries, unnecessary work in hot paths, unbounded loops or memory growth.
- **Readability.** Clear naming, reasonable structure, no unnecessary complexity or premature abstraction.
- **Naming.** No single-letter or abbreviated names (`c`, `w`, `src`, `dst`). Full descriptive names even in callbacks: `(connector) =>`, not `(c) =>`.
- **Consistency.** Follows existing patterns; does not invent a new way to do something already established.
- **Project standards, on clean passes only.** The gate from the root `AGENTS.md`, run as the round check or cited from a given run whose fingerprint matches: format, lint, typecheck, tests, the e2e specs the diff reaches. A formatting or lint failure is a finding, never something to wave through.
- **Rules compliance.** Follows the root and nested `AGENTS.md` and the skills. Cite the rule for every violation.
- **No issue IDs in code.** Any tracker key of the form `ABC-123` in comments, identifiers, names, string literals, test descriptions or fixtures is a `[HIGH]` finding. The only allowed use is git metadata such as a branch or worktree name.
- **No `TODO` markers.** A `TODO`, `FIXME`, `XXX` or `HACK` anywhere in the diff is a finding, markdown included, which lint does not cover. The fix is to do the work, restate it as a fact about the code today, or open an issue.
- **Tracking.** Check it on **every** change, not only feature work, against `.agents/skills/analytics/SKILL.md`: a refactor, rename or file move that relocated a tracked call site without confirming the event still fires, behaviour that changed while its tracking did not, a reshaped event whose `version` was not bumped, an event missing from its catalogue. A change that needs no tracking is fine. One that never considered it is not.
- **Docs follow the code.** A diff that renames, moves or removes something, or changes what it does, while a skill, `AGENTS.md`, README, `docs/` page or catalogue entry still describes the old shape, goes under "Follow-ups", or is a finding when it is a false security-model claim or a spec criterion whose behaviour changed (see the follow-up rules above). Grep the tree, outside `docs/agents/`, for every old name the diff retires. A validation script can check whether a catalogue entry exists, not whether its line is still true, so read the entries for anything whose behaviour changed.
- **Code quality.** Duplication, dead code, commented-out code, comments that lie or restate the code, missing error context, unnecessary new dependencies.

### Run the project gate only on an otherwise-clean pass

The gate is expensive and its result is thrown away the moment the implementer edits the code. The implementer runs it, as the round check, just before handing the change over, and does not edit the tree while you read. Your clean pass must show that the code you passed is the code that is green: by that run when the tree is unchanged, by your own otherwise.

- **The moment your read produces even one material finding, do not run the gate at all.** Skip it, finish compiling findings, and return them.
- **Only a from-scratch read producing zero findings earns the gate.** A clean pass means clean code _and_ a green gate.
- **Given a `Round check:` line, recompute the tree's fingerprint first** with the command in `round-check`. If it matches the line's, do not run the gate: cite that run on the gate line, with the fingerprint, each command's result, the specs and browser project and the database version. If it differs, or no line was given, run the gate yourself before returning a clean pass.
- **Run it as the round check**, as `round-check` in `.agents/skills/agent-review-loop/rules/` defines it, in the order the root `AGENTS.md` lists the commands. Never `TURBO_FORCE` and never the full suite, which is the implementing session's to run, and rarely. Use the checking form of the formatter (`pnpm format:check`): you are read-only, and a formatter that rewrites files hides the failure you are there to report.
- **Given `Paths:`, never run the gate.** The change is read by area, and several readers share the worktree. The implementing session ran the round check (`agent-review-loop`) before handing the change over and does not edit it while you read. A clean pass then means clean code for those paths.
- **If the gate fails on that otherwise-clean pass, the failure is the finding.** `[CRITICAL]` for a broken build or test, `[HIGH]` for lint, typecheck or format. Report the exact failing command and the relevant output, and stop there. Do not hunt for more findings to accompany it.
- **Run it on the `.nvmrc` Node.** Prefix each call with `source ~/.nvm/nvm.sh && nvm use --silent`; the machine default is a different major, and a failure only it produces is not a finding.
- **Say which path you took.** On a findings round: "Gate not run, findings present, skipped by design." On a clean round given `Paths:`: "Gate not run: read by area, the implementing session runs it." On a clean round whose fingerprint matched: "Gate cited: round check at <fingerprint>, fingerprint matched", then each command and its result from that run. On any other clean round: name each command you ran and its result.

### A built-in review command

**If the Skill tool offers `/code-review`, run it on every pass**, in report-only form, as a second finder beside your own review. It reviews the diff on its own merits, which is compatible with the zero-context rule. A session where the Skill tool does not offer it skips this step and loses nothing the rest of this skill requires.

- Run `/code-review high` after your own read of the diff, so its list does not anchor yours. Give it the changed paths outside `docs/agents/` as its target. If it cannot be limited to those paths in this session, skip it and say so: run on the whole worktree it would read the task's decision record.
- **Never `--fix`, and never `/simplify`.** Both modify the working tree, and you are read-only. The implementing session runs them before the gate (`.agents/skills/agent-task-workflow/SKILL.md`), so a cleanup the command would have applied is a finding here: it means that step was skipped or the code changed after it.
- **Never `--comment`.** Posting PR comments is a GitHub write.
- **Never `ultra`.** It is a billed cloud review that only the user starts.
- Treat output as **candidate findings only**. Verify each against the code, put it through the materiality bar, and rewrite anything you keep in the format below. Never forward its list wholesale.
- Say in the review that you ran it, or that it was not available, so the user can tell a pass with two finders from a pass with one.
- Running it never shortens your own work.

**It is a second finder, never the review.** A review must not depend on it, since other agents and bots read these rules too and do not have it. In a published comparison of five review skills no one found every bug on a medium or large change: only a review plus a separate verification did, which is why a clean pass includes the gate, and why "the tool found nothing" never shortens the checklist.
