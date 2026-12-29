---
title: Performance review
tags: review, performance, core-web-vitals, bundle, database, cache
---

## Performance review

Read `.agents/skills/performance/SKILL.md` and `.agents/skills/react-performance/SKILL.md`, and the project's budgets in its specs. When the diff touches a query, a table or an index, also read `.agents/skills/database/SKILL.md` with its `query-performance` rule. When it touches a cached read, or a write to something cached, read `.agents/skills/caching/SKILL.md`.

You read code, so everything you report is a hypothesis about a measurable effect. Report only what the code makes near certain, and say what measurement would confirm it.

For each route the diff adds or changes:

- **What is the largest element, and how does it load?** A hero image that is lazy, has no dimensions, is set from CSS, or arrives through a client fetch is a finding.
- **What can shift?** Media without reserved space, a font loaded outside the framework's font system, content injected above the fold after load.
- **What was added to the client bundle?** A new dependency imported into a client component, a barrel import, a server-only library reaching the client, a `"use client"` placed higher in the tree than it needs to be. Name the import.
- **Did a static or cached route become dynamic?** A new read of cookies, headers or search params in a layout or page, or a removed cache directive, with no decision recorded for it.
- **What third-party script was added**, and with what loading strategy.
- **What runs on every interaction or every keystroke** that the diff added.

For each query, table or index the diff adds or changes:

- **How many statements does one request or one job run?** A query in a loop, a `map` or a per-row component, and awaits in a row that could run together. Say how the count grows.
- **What bounds the rows?** A list with no limit, a limit applied after the read, an offset with no cap on its depth.
- **Which index serves it?** Name it, from the schema. Report a filter, join or sort on a growing table that none serves, a condition on a computed value beside an index on the bare column, an `or` across columns, and a partial index whose condition the query does not imply.
- **Does each new foreign key have an index on its referencing column?**
- **What does a repeated job read each run**, and does a row it cannot finish ever leave its condition?

For each cached read, and each write to something a cached page shows:

- **Who clears it?** List the writers, jobs and cascades included, and report one that does not. Check that the clear runs after the commit, and that the entry has a lifetime as well.
- **Is it tagged with every entity it shows**, the rows of a list included?
- **Can a visitor mint keys** through a free parameter?
- **With several instances, does the clear reach all of them?**

A small table that stays small needs no index, and a page few people open needs no cache. Say what grows, and with what.

Leave micro-optimisation alone. A finding names the route, the mechanism, the metric it would move, and the trace, build output or query plan that would confirm it.

List under "Follow-ups" the measurements from the skill's per-route list that this change calls for, so the report can say whether each was taken.
