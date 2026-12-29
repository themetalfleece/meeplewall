# 0004. Exactly one sync worker

- **Date:** 2026-12-15
- **Status:** accepted

## Context

The BGG rate limit lives in the sync worker's process, so two workers would double the rate. The docs said run one; nothing enforced it.

## Numbers on the day

- One rate limiter per process.
- A host can start a second replica by mistake.

## Options

|                                | Postgres advisory lock at startup | Deploy config only                      |
| ------------------------------ | --------------------------------- | --------------------------------------- |
| Meets which numbers            | Enforced whatever the deploy runs | Nothing to build                        |
| Fails or strains which numbers | A second worker idles             | A misconfiguration doubles the BGG rate |
| New things to operate          | Nothing new                       | Nothing new                             |
| Cost at the stated volume      | None                              | None                                    |
| What breaks when it is down    | Syncs pause until the holder dies | The BGG limit                           |
| Cost to change later           | Low                               | Low                                     |

## Decision

The sync worker takes a session advisory lock before it claims anything, and waits while another holds it.

## Consequences

A crash frees the lock with its connection, so a standby takes over. A standby answers `/healthz` with 200, so a deploy that waits for it to be healthy goes on to stop the holder. The worker holds the lock on a connection of its own (`acquireSessionLock`, `@meeplewall/db/locks`) and starts the job runner only once it holds it. Losing that connection stops the runner and exits the process, so the deploy restarts it behind the lock rather than letting it run unlocked. The image processor takes no lock: it never calls BGG.

## Revisit when

Syncs need more throughput than one rate-limited process gives.
