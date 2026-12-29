---
title: A value the UI does not display belongs in a ref
impact: MEDIUM
tags: rerender, refs
---

## Use `useRef` for transient values

If a value changes often and nothing renders it, `useState` buys only re-renders. A ref holds it without them.

Typical cases: a pointer position during a drag, a last-seen timestamp, a mirror of prior state kept for diffing in analytics.

For the "most recent action wins" pattern specifically, do not hand-roll a counter ref. Use one shared stale-guard hook (`useStaleGuard` in `@scope/react/asyncGuards`, see `.agents/skills/shared-libraries/SKILL.md`), which supplies the monotonic counter and a stable identity for dep arrays, so every caller has the same semantics.
