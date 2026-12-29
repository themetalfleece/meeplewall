# 0012. Caps for game fetches, and Turnstile loaded only when asked

- **Date:** 2026-12-20
- **Status:** accepted; amends [0006](0006-abuse-protection.md)

## Context

A visitor can make the site fetch any game id from BGG: a game page for an id nobody has synced asks for it. Each fetch is a whole BGG request for one game, at the worker's pace of one request every 5 seconds, and ids are easy to enumerate. ADR 0006's caps count only never-synced usernames. ADR 0006 also loads Turnstile's script on every page, though only a page that starts a fetch asks for a token, so every visitor sends Cloudflare browser signals on pages that never need them.

## Numbers on the day

- One worker, one BGG request every 5 seconds, shared by collections and games (ADR 0011).
- A game fetch is one request for one id; a collection's games go 20 to a request.
- Today: no cap on game fetches; Turnstile's script on every page.

## Options

|                                | Own caps for game fetches, counted by their own record | Reuse the collection caps | Count game jobs by queue priority    |
| ------------------------------ | ------------------------------------------------------ | ------------------------- | ------------------------------------ |
| Meets which numbers            | Bounds the wait and a scanner per IP and site-wide     | No new table              | No new table                         |
| Fails or strains which numbers | A table of IP hashes for an hour                       | A game is not a username  | A raised collection batch counts too |
| New things to operate          | Nothing new                                            | Nothing new               | Nothing new                          |
| Cost at the stated volume      | Free                                                   | Free                      | Free                                 |
| What breaks when it is down    | No game fetch starts; stored games still show          | Same                      | Same                                 |
| Cost to change later           | Low                                                    | Low                       | Low                                  |

## Decision

A game fetch needs a fresh Turnstile token, verified by the server before anything is queued, as a sync does. Each fetch the site queues writes a row with the visitor's IP hash and the game id, and the caps read those rows, never the queue's priorities: at most 30 game fetches waiting site-wide, 120 started an hour site-wide, 20 started an hour per IP, and 5 waiting at once per IP. A request that joins a fetch already queued passes no cap and writes no row. All of it is counted in Postgres under the same lock as a sync request.

Turnstile's script loads on a page only when the page first asks for a token, not on every page.

## Consequences

The privacy page says the bot check runs on a page that starts a fetch, and that the server keeps, for an hour, which games an IP hash asked for, for the caps. A shared IP can hit the per-IP caps, as it can for collections. The first token on a page waits for the script to load, a few hundred milliseconds. A page that never starts a fetch sends Cloudflare nothing beyond the request through its network.

## Revisit when

Real visitors report the busy message on game pages, or the site-wide hourly cap is reached daily.
