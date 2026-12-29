# 0009. No database backups

- **Date:** 2026-12-15
- **Status:** superseded by [0013](0013-database-backups.md)

## Context

Every row in Postgres is a cache of BGG or derived from it.

## Numbers on the day

- Rebuild time at the BGG rate: unknown until production has data.

## Options

|                                | No backups                                                        | Daily dump to R2       |
| ------------------------------ | ----------------------------------------------------------------- | ---------------------- |
| Meets which numbers            | Nothing to run                                                    | Fast restore           |
| Fails or strains which numbers | A loss means a slow rebuild, with collections re-fetched on visit | A job to run and check |
| New things to operate          | Nothing                                                           | A cron                 |
| Cost at the stated volume      | None                                                              | Cents                  |
| What breaks when it is down    | -                                                                 | -                      |
| Cost to change later           | Low                                                               | Low                    |

## Decision

No backups. A lost database is rebuilt on demand as visitors return.

## Consequences

Curated config lives in the repo, so nothing operator-made lives only in Postgres. The removal blocklist would be lost; the operator would re-apply it from their email.

## Revisit when

Anything stored in Postgres stops being rebuildable from BGG, such as the removal blocklist growing past a handful.
