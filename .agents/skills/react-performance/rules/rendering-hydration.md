---
title: What suppressHydrationWarning actually does
impact: MEDIUM
tags: rendering, hydration
---

## Hydration mismatches

A value that legitimately differs between server and client (a locale-formatted time, a relative duration) produces a hydration warning.

**`suppressHydrationWarning` silences the warning and stops React repairing the text.** It is not a repair mechanism. The server-rendered text stays on screen until something else re-renders that node.

So it is correct only where the server value is itself acceptable to display, and wrong wherever the client value is the true one.

When the client value is the true one, render a stable placeholder on the server and fill it in after mount. A Suspense boundary alone does not help: its content is server-rendered and streamed like the rest.

Timestamps are the common case. A `Timestamp` value object whose constructors are total, returning `null` for anything that does not describe an instant, keeps an unparseable wire field from reaching a formatter as `NaN`. See `.agents/skills/data-modeling/SKILL.md`.
