---
title: Use the updater form
impact: MEDIUM
tags: rerender, state
---

## Use functional setState updates

When the next state depends on the previous, pass a function. Reading the current value from the closure captures a stale one when several updates batch.

**Incorrect:**

```ts
setFilters({ ...filters, category });
```

**Correct:**

```ts
setFilters((previous) => ({ ...previous, category }));
```

### The analytics caveat

**Never emit an analytics event, or run any other side effect, inside an updater.** What to do instead is "Never emit inside a state updater" in `.agents/skills/analytics/SKILL.md`.
