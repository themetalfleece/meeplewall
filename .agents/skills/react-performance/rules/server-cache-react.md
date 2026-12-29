---
title: Deduplicate a read within one request
impact: HIGH
tags: rsc, caching
---

## Per-request deduplication

When several components in one render tree need the same read, wrap it so the work happens once per request rather than once per caller.

Server reads get this through the `use cache` seam: every cacheable route has a short cache window that collapses identical same-burst reads into one upstream call.

Prefer merging reads into one route over adding another per-item GET fired in the same burst. Six concurrent connections per origin over HTTP/1.1 is the real budget, and a burst of per-item GETs spends it on overhead.

See `.agents/skills/server-reads/SKILL.md`.
