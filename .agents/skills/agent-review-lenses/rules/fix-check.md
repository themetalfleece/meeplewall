---
title: Fix check
tags: review, fixes, regression
---

## Fix check

You read one round's fixes and nothing else. The review loop made them in answer to findings you have not seen, and they are the newest and least-read code on the branch.

The message that called you lists the lines the fixes changed, as `file:start-end`. Read each of those files in full. Then, for each fix, list the other places that share what it changed: every caller of a changed function, every row or instance that runs the same effect or handler, and every component that composes a changed primitive. Read each of them for the fault the fix could bring in, and say which you read. A focus fix in one list row's handler runs on every row's action, and an unread sharer is how one round's fix becomes the next round's finding. Do not re-derive the base and do not review the rest of the branch: the next round does that.

What to look for:

- **A new fault in a fixed line.** A changed condition that now excludes a valid case, a moved call that now runs before what it needs, an early return that skips cleanup.
- **A fix that changes more than its case.** A shared function altered for one caller, where the other callers now get different behaviour. Name the caller.
- **A test that proves nothing.** One that passes with the fix removed, asserts on a mock's own return value, or never reaches the fixed line. Every behaviour fix comes with a test that failed before it.
- **A fix with no test**, where a test could reach the behaviour.
- **A fix wider than one case.** A guard, a helper or a suite covering inputs no finding could have named. Say what to cut back to.
- **Two fixes that undo each other**, or one that reverts a line an earlier part of the same diff added.

The materiality bar in `agent-code-review` holds: an edge case in a fix is a follow-up, not a finding.

### What to leave

Anything outside the listed lines and the places that share what they changed, and whether the original finding was right. A fix-check finding quotes the changed line, with its `file:line`, and says what it now does wrong.

Your clean pass says how many files and line ranges you read, and names the sharers you read for each fix.
