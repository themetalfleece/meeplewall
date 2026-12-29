# 0006. Abuse protection for syncs

- **Date:** 2026-12-15
- **Status:** accepted; amended by [0012](0012-game-fetch-caps-and-lazy-turnstile.md) (Turnstile loaded only when a page asks for a token; caps for game fetches)

## Context

Any visitor can make the site fetch any username from BGG. Each new username costs database rows and BGG requests, and a large one ties up the single worker for minutes.

## Numbers on the day

- One worker at a rate-limited pace.
- Today: one sync start per username per minute, nothing per IP or overall.

## Options

|                                | Turnstile, per-IP cap, queue cap, priority           | Per-IP cap only |
| ------------------------------ | ---------------------------------------------------- | --------------- |
| Meets which numbers            | Stops scripted floods and keeps refreshes responsive | No vendor       |
| Fails or strains which numbers | A Cloudflare dependency on every page                | A botnet passes |
| New things to operate          | Turnstile keys                                       | Nothing new     |
| Cost at the stated volume      | Free                                                 | None            |
| What breaks when it is down    | Stored copies still show; new syncs wait for a token | -               |
| Cost to change later           | Low                                                  | Low             |

## Decision

Turnstile runs invisibly on every page. A fresh token is required for every request that can start a sync: submitting a username, and opening a collection link directly when its copy is missing or stale. The server verifies the token before it queues anything. The stored copy itself renders without a token, so crawlers and visitors without JavaScript still see it. At most 10 never-synced usernames per IP an hour; at most 50 pending syncs, beyond which a new username gets a busy message; a visitor's refresh runs before visit-started syncs. Limits are counted in Postgres.

## Consequences

The privacy page names Cloudflare. A shared IP (a school, a carrier NAT) can hit the cap.

The cap keeps no address: only an HMAC of the IP (an IPv6 address by its /64, an IPv4-mapped one in any spelling as its IPv4 address) with a server secret, for one hour. When Cloudflare's siteverify cannot answer (unreachable, a timeout, an error), no sync starts: the check fails closed, and the stored copy stays. The client IP is `CF-Connecting-IP`, trusted only while the origin accepts nothing but Cloudflare's traffic: a client reaching the origin directly could set it to anything.

## Revisit when

Real visitors report the busy message, or the queue cap is reached daily.
