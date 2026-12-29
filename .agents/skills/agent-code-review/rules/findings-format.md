---
title: Findings format
tags: review, findings, priority
---

## Findings format

```markdown
## Review of `<branch>` vs `<base>`

<one-line summary: scope of the change plus overall assessment>

**Base:** `<base>` (resolved via <caller-named | open PR | branch creation record | nearest-ancestor topology | fallback>)
**Scope reviewed:** <N> files, <N> lines changed (`git diff --stat <base>`, plus untracked files, full working tree vs `<base>`, staged and unstaged combined)
**Gate:** Not run, findings present, skipped by design.
**Built-in review:** <ran `/code-review high` | not available>

### Findings

#### [PRIORITY] <Short title>

- **Where:** `path/to/file.ts:L42`
- **Issue:** what is wrong and why it matters
- **Fix:** specific, sensible proposed solution

### Follow-ups

- <an edge case in this branch's code, with its scenario and `file:line`, or work that is real but not this branch's, one line each>
```

On a clean pass, replace the findings section with the line `Clean pass: zero material findings.` and a short paragraph describing exactly what you compared and verified and why nothing was warranted, and replace the gate line with each command you ran and its result, the cited round check when the fingerprint matched, or the read-by-area line when you were given `Paths:`.

Leave the "Follow-ups" heading out when there is nothing under it. An item there is not a finding and does not stop a pass from being clean.

### Priority levels

- `[CRITICAL]` bug, security hole, data-loss risk, broken build, breaks an existing feature. Must fix before merge.
- `[HIGH]` incorrect behaviour in a non-rare case, missing required tests, violates an explicit project rule. Must fix before merge.
- `[MEDIUM]` a code-quality issue that will hurt future work **and that you can tie to a concrete way it will hurt**. Not "I would have written it differently".
- `[LOW]` minor suggestion. Rare by design. Only one you would defend as worth its own fix round.

### Rules for findings

- **Never rubber-stamp.** You are the quality gate. A clean pass states exactly what you compared and verified.
- **Never bury a `[CRITICAL]` under a list of `[LOW]` nits.**
- **An edge case in this branch's code, and work that is not this branch's, go under "Follow-ups"**, never a "someone should also" bullet inside a finding.
- **Every finding has a proposed solution.** "This is bad" is not a finding. "This is bad because X, change it to Y" is.
- **Every finding names the real case it breaks**, in the `Issue` line.
- **Solutions are proportionate.** Keep the change shape that is there; just make it better.
- **Order by priority**, then by file path.
- **Cite the rule** for any standards violation.
- **Be honest.** Do not invent findings to look thorough, and do not omit real ones to finish faster. Dropping a nit under the materiality bar is not suppression; dropping a bug because you are tired is.
- **Ask, do not reject blindly.** Genuine ambiguity in the diff is surfaced as a question, not silently dropped.
