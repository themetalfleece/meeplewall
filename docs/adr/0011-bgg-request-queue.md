# 0011. Every BGG request through one Postgres queue

- **Date:** 2026-12-15
- **Status:** accepted

## Context

A sync today claims a collection row, then fetches the collection and every missing or stale game inline, at the client's rate. A burst of new collections serialises behind one long sync, duplicate game fetches across collections are not merged, and nothing orders a visitor's refresh ahead of background work. Every BGG game request should go through a queue, in Postgres rather than a broker.

## Numbers on the day

- BGG rate: about one XMLAPI2 request every 5 seconds today (estimated safe; BGG publishes no number). [0014](0014-live-updates-and-cached-collections.md) raises it to one every 2.
- A `thing` request carries up to 20 games, so a 500-game collection that is all new is 25 requests, about 2 minutes.
- Peak queue: unknown; capped at 50 pending syncs (ADR 0006).
- One worker drains it (ADR 0004).

## Options

|                                | graphile-worker (chosen)                                        | Postgres, existing leased tables                 | RabbitMQ or Redis             |
| ------------------------------ | --------------------------------------------------------------- | ------------------------------------------------ | ----------------------------- |
| Meets which numbers            | Priorities, one job per key, backoff and cron built in          | Already built and tested for syncs and images    | Push delivery                 |
| Fails or strains which numbers | A dependency to learn; polling or LISTEN latency under a second | Priority, dedupe per game and cron to hand-build | Nothing here needs push speed |
| New things to operate          | Nothing: tables in the same Postgres                            | Nothing                                          | A broker and its failure mode |
| Cost at the stated volume      | None                                                            | None                                             | A second service              |
| What breaks when it is down    | Postgres down means the site is down anyway                     | Same                                             | Syncs stop on their own       |
| Cost to change later           | Medium                                                          | Medium                                           | High                          |

## Decision

Every BGG request is a job in one Postgres queue, drained by the sync worker at BGG's rate. A sync becomes a collection job; when it finishes, it queues `thing` jobs of up to 20 games for the games that are missing or over 30 days old. Jobs are keyed by collection or game, so a second ask while one is queued is merged. A visitor's refresh has a higher priority than a visit-started sync, which is higher than a game refetch. The daily image sweep and retention run from the same queue's scheduler.

graphile-worker backs the queue (2026-12-15): priorities, job keys, retries with backoff and cron on the same Postgres. Only a new `packages/jobs` imports it, and the image jobs and every schedule move onto it, so there is one queue system. The hand-built leased tables (`collection_syncs` claims, `image_jobs`) are retired. `.agents/skills/vendor-graphile-worker/SKILL.md` holds its rules and traps.

## Consequences

The web app only inserts jobs, so it stays off BGG entirely. A collection shows its games as their `thing` jobs finish, not all at once. Every handler must be safe to run twice, since delivery is at least once. A game already in a pending batch is waited on, not fetched again; the queue's public view has no payload, so a batch's key names its ids. BGG's "still building" answer reschedules the collection job rather than holding the worker. The leased-claim code in `packages/db`, `image_jobs`, `refresh_log` and `packages/worker-runtime`'s poll loop are gone.

## Revisit when

The queue's wait regularly passes 5 minutes, or BGG publishes a rate that allows more than one worker.
