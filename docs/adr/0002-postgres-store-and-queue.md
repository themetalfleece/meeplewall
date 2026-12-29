# 0002. Postgres as the store and the queue

- **Date:** 2026-12-15
- **Status:** accepted

## Context

The apps need a cache of BGG data and two job queues (collection syncs, image jobs).

## Numbers on the day

- Data: a cache of BGG; collections of tens to thousands of games.
- Jobs: one sync per stale collection visit; two image jobs per new game.
- Consistency: a job is claimed by one worker with a lease.

## Options

|                                | Postgres for both                                       | Postgres plus Redis queue     |
| ------------------------------ | ------------------------------------------------------- | ----------------------------- |
| Meets which numbers            | One thing to run; jobs commit with the rows they change | Push-based jobs               |
| Fails or strains which numbers | Polling latency of a second or two                      | Two stores, two failure modes |
| New things to operate          | Nothing new                                             | Redis                         |
| Cost at the stated volume      | None extra                                              | A second service              |
| What breaks when it is down    | The site                                                | Jobs                          |
| Cost to change later           | Medium                                                  | Medium                        |

## Decision

Postgres 19, the only supported major (user, 2026-12-15), holds the data and the queue. The queue is graphile-worker's `graphile_worker` schema (ADR 0011), which replaced the leased claims this ADR first chose. Migrations, ours then the queue's, run at worker startup under an advisory lock; the web app never migrates.

## Consequences

No second store to run. A job is enqueued in the same transaction as the rows it goes with, so a rollback leaves nothing queued. graphile-worker wakes on `LISTEN`/`NOTIFY` and polls as a fallback. Nothing is deployed yet, so the hand-built queue tables were dropped outright in migration `0005`, the one exception to the add-only migration rule.

## Revisit when

Job volume makes polling a measurable load, or a job needs sub-second pickup.
