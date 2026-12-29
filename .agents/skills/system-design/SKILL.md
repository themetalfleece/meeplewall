---
name: system-design
description: >-
  How to make a structural decision: a database or other store, a queue, a
  cache, a new service, a background job, a third-party platform, or splitting
  the app. Read at intake when a task adds or replaces one of these, before
  recommending a technology, and before writing an ADR. Covers the numbers to
  get first, the default to start from, the comparison table every
  recommendation carries, the pre-mortem, and when a decision needs a record.
---

# System design

A model asked "which database" answers from popularity. This skill makes the answer come from this project's numbers, start from the least machinery that fits, and leave a record of why.

The decision is the user's. The work here is to make it a small, well-informed choice. It runs inside intake (`.agents/skills/agent-intake/SKILL.md`): the questions below go into its rounds and the outcome goes into its decision record.

## When this applies

A task that adds, replaces or removes a place data lives, a process that runs outside a request, a network boundary between parts of the system, or a vendor the system depends on at runtime. Choosing between two libraries is `.agents/skills/package-management/SKILL.md`.

## Get the numbers before any option

Do not name a technology until these are known. Read what the code and the hosting config can tell you. Ask the user the rest, and accept "unknown" as an answer that then counts as a risk.

- **Data.** What the records are, how they relate, how many now and in a year, how large, how long they are kept.
- **Access.** Reads and writes per second at a normal peak. The slowest acceptable response. Which queries the product needs, since those decide more than volume does.
- **Correctness.** What must never be lost or seen stale, and what can lag by seconds or minutes. What two writers at once must not do.
- **Recovery.** How much data may be lost and how long the product may be down after a failure, and how a backup is restored and tested.
- **Tenancy and access.** Whose data it is and how it is kept apart (`.agents/skills/security/SKILL.md`).
- **Runtime.** Where the app runs and what that imposes: request time limits, no long-lived process, connection limits per instance, cold starts, regions.
- **People and money.** Who runs it at night. The monthly budget. What the team already operates.
- **Exit.** How long this must last, and what migrating away would take.

## Start from what is already there

The default is the machinery the project already runs. The order to try:

1. The existing database, with a table, an index or a column.
2. What the framework and platform already provide: its cache, its deferred work after a response, a scheduled function.
3. A managed service of the kind the team already uses.
4. Something new to operate.

Move down a step only for a number from the section above that the step above cannot meet. Write that number down. "It will scale better" without a figure is not a reason.

Common moves that need such a number:

- **A second database** beside the first. Usually a column type, an extension or an index covers it.
- **A queue.** Needed when work must survive a crash, be retried, be rate-shaped, or outlast the platform's request limit. Deferred work after the response is lost if the instance dies.
- **A cache you manage.** Needed when the framework's cache cannot hold it or cannot be invalidated the way the product requires. Every cache adds an invalidation decision and a per-user leak risk. The layers to try first are in `.agents/skills/caching/SKILL.md`.
- **A separate service.** Needed for a different runtime, a different scaling shape, an isolation requirement, or a team boundary. It costs a network call that fails, a second deploy, and a contract to version. A module boundary inside the app gives the separation without those.

Check platform limits in the provider's current docs before relying on them (`.agents/skills/find-docs/SKILL.md`). They change, and remembered figures go stale.

## Compare in a table

Offer two or three real options, always including the default, in one table. A recommendation without the table is not ready to show.

|                                | Option A (default) | Option B | Option C |
| ------------------------------ | ------------------ | -------- | -------- |
| Meets which numbers            |                    |          |          |
| Fails or strains which numbers |                    |          |          |
| New things to operate          |                    |          |          |
| Cost at the stated volume      |                    |          |          |
| What breaks when it is down    |                    |          |          |
| Cost to change later           |                    |          |          |
| What would make us revisit     |                    |          |          |

Fill cells with facts about this project. An empty or generic cell means the numbers are not in yet. "Cost to change later" matters most: prefer the option that is cheap to leave when the numbers are uncertain.

Then recommend one, in a sentence that names the number that decided it.

## Pre-mortem

Before the user decides, spawn one fresh subagent with the table and the numbers and nothing else:

```text
It is a year from now and the recommended option in <path> was a mistake. Read it and the repository at <path>. Do not edit anything. Give the three most likely reasons it failed, each tied to a number or constraint in the document or to something in the code, and what would have shown it earlier.
```

Add what survives checking to the table's "fails or strains" and "revisit" rows.

## Record it

Write an ADR from `.agents/templates/adr.md` into the project's `docs/adr/` when all three hold: the decision is costly to reverse, a later reader would wonder why, and there was a real alternative. Otherwise the intake decision record is enough.

The ADR holds the numbers as they were on the day, the table, the choice, and the revisit triggers. It is never edited to match a later decision. A new ADR supersedes it.

A decision that brings in a third-party service also produces that vendor's skill (`.agents/skills/agent-vendor-skills/SKILL.md`), and what the vendor receives goes into the privacy inventory (`.agents/skills/privacy/SKILL.md`).

When a task finds the system has crossed a revisit trigger in an existing ADR, say so to the user. Do not act on it unasked.
