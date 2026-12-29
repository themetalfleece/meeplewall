# 0014. Server-sent events for waiting pages, and collections cached by fingerprint

- **Date:** 2026-12-23
- **Status:** accepted; sets the BGG pace of [0011](0011-bgg-request-queue.md) and [0012](0012-game-fetch-caps-and-lazy-turnstile.md) to one request every 2 seconds

## Context

A page that waits on a sync, a game fetch or a cover asked a status route every 2 seconds, or re-rendered every 10. Every collection page read its items, games, tags and images from Postgres on each request, though they change only when a worker writes them. One web process, two workers and one Postgres run the site (ADR 0001, 0002).

## Options considered

| How a page hears of a change | Server-sent events from Postgres `NOTIFY` | Polling, as before        | WebSockets                   |
| ---------------------------- | ----------------------------------------- | ------------------------- | ---------------------------- |
| Fits one-way status          | Yes, over plain HTTP                      | Yes, up to 2 seconds late | Two-way, more than is needed |
| New things to operate        | One listening connection                  | None                      | A server beside Next's       |
| What breaks when it is down  | Pages poll                                | Pages wait                | Pages need a fallback too    |

| How a cached collection goes stale | A fingerprint of its rows in the key | A tag the workers expire      | A few minutes of `cacheLife` |
| ---------------------------------- | ------------------------------------ | ----------------------------- | ---------------------------- |
| A write by hand, or a removal      | Shows at once                        | Shows once someone expires it | Shows minutes later          |
| A worker that fails to call back   | Nothing to miss                      | Stale until the next one      | Nothing to miss              |
| Cost of a read                     | One query over the row versions      | None                          | None                         |

## Decision

Workers announce a change with `NOTIFY` on their own transaction, so it is heard once the rows are committed. The web process holds one listening connection and one stream per waiting page. A message is always the whole status, read again from the database, so a lost notification or connection costs time and never truth: every stream also reads every 15 seconds. `@meeplewall/live-updates` owns the streams, their limits and the reconnects. The 2 second poll stays for a page no stream reaches.

A collection is cached under a digest of its rows' `xmin`, the transaction that last wrote each. Any write changes it.

## Consequences

A second web process would need nothing new for the streams, but its limits would count alone. `xmin` changes for every row when a database is restored from a dump, which only misses the cache once. Every tag is in the digest, a few hundred rows, so a tag BGG renames makes every collection miss once. A host that buffers responses would break the streams without breaking the pages.

## Revisit when

More than 500 pages wait at once, or a proxy in front of the site starts holding responses back.
