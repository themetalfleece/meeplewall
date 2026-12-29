---
name: debugging
description: >-
  The discipline for a bug whose cause is not obvious from reading the code, a
  failure that only happens sometimes, and a performance regression. Read when
  the user reports something broken, throwing, failing or slow, when a test
  fails for a reason you cannot name, and before proposing a fix you have not
  watched fail. Covers building a one-command check that goes red on the bug,
  shrinking it, ranking hypotheses, instrumenting, and the regression test.
upstream: mattpocock/skills
---

# Debugging

Adapted from Matt Pocock's `diagnosing-bugs` (see `.agents/skill-lock.json`).

The failure this prevents is reading code, forming a theory, changing something, and reporting it fixed without ever having seen the bug happen. A fix for a bug you did not reproduce is a guess.

A bug with an obvious cause, a typo or an off-by-one visible on the failing line, needs only steps 5 and 6.

## 1. Build a check that goes red

**Before any theory, get one command that fails because of this bug.** Everything after this consumes it. Spend most of the effort here.

Ways to build one, cheapest first:

1. A failing test at whatever level reaches the bug: unit, integration, e2e.
2. A `curl` or small script against the running dev server.
3. A browser script that drives the page and asserts on the DOM, the console or the network (`.agents/skills/agent-app-check/SKILL.md`).
4. A captured request, payload or event log replayed through the code path.
5. A minimal harness that calls the one function with the real inputs.
6. A loop over many random or recorded inputs, for "sometimes wrong".
7. `git bisect run` with the check, when it worked at a known commit.
8. The same input through the old and the new version, diffed.

The check is ready when it has run at least once and is:

- **Red on this bug.** It asserts the symptom the user described, not "does not crash".
- **Deterministic.** The same verdict every run.
- **Fast.** Seconds.
- **Runnable unattended.**

For a bug that happens sometimes, the aim is a higher failure rate, not a clean repro: run the trigger a hundred times, in parallel, under load, with delays injected at the suspected point. Half the time is workable. One in a hundred is not.

**If you cannot build one, stop and say so.** List what you tried and ask the user for what would make it possible: access to the environment where it happens, a captured artifact such as a HAR file or a log, or leave to add temporary logging in production. Do not go on to theories without it.

Redact secrets from any command, output or captured artifact you show. Captures carry auth headers.

## 2. Confirm it is the same bug, then shrink it

Check the red result is the failure the user reported and not a neighbour. Then remove inputs, steps, config and data one at a time, rerunning after each, until removing anything more turns it green. What remains is the smaller space to search and, later, the regression test.

## 3. Rank several hypotheses

Write three to five before testing any. One hypothesis anchors on the first plausible idea.

Each one states a prediction: "if this is the cause, changing X makes it pass" or "makes it worse". A hypothesis with no prediction is a feeling. Sharpen it or drop it.

Show the ranked list to the user and continue with your ranking. They often know which was just deployed or already ruled out.

## 4. Instrument one variable at a time

Each probe tests one prediction. A debugger or a REPL beats logging when available. Otherwise log at the boundary that separates two hypotheses, never everywhere.

Prefix every temporary log with one unique tag so cleanup is a single search.

For a performance regression, measure first: a timing harness, a profile or a query plan as the baseline, then bisect. Reasoning about which line is slow is usually wrong.

## 5. Regression test first, then the fix

Turn the shrunken repro into a failing test (`.agents/skills/testing/SKILL.md`), watch it fail, apply the fix, watch it pass. Then rerun the original check from step 1 on the full scenario.

The test goes at a level where it exercises the bug the way it really occurs. If the only place to put it is too shallow to reproduce the chain that caused the bug, say so in the report instead of writing a test that gives false confidence.

Fix the cause. If the fix is a guard around the symptom, say what the cause is and why it is not being fixed.

## 6. Clean up

- The original check passes.
- Every tagged log is gone. Search for the tag.
- Throwaway harnesses and scripts are deleted.
- The report states which hypothesis was right and what the cause was.

Then the task continues through the normal finish in `.agents/skills/agent-task-workflow/SKILL.md`. If the cause was something these skills should have warned about, write it down there.
