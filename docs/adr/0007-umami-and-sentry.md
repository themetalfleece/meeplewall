# 0007. Umami for analytics, Sentry for errors

- **Date:** 2026-12-15
- **Status:** accepted

## Context

Nothing measures visits or reports errors; logs are JSON on the console.

## Numbers on the day

- No cookies wanted, so no consent banner. Since 2026-12-20 one preference cookie exists, the split divider's position (`meeplewall-split`, set only when the visitor moves it, holding a number alone); analytics still sets none.
- Three processes to watch.

## Options

|                                | Umami self-hosted, Sentry hosted                   | None                    |
| ------------------------------ | -------------------------------------------------- | ----------------------- |
| Meets which numbers            | Cookieless counts; error reports with stack traces | Nothing to run          |
| Fails or strains which numbers | Two more things to keep patched or configured      | Blind to errors and use |
| New things to operate          | Umami beside the apps                              | Nothing                 |
| Cost at the stated volume      | Sentry free tier                                   | None                    |
| What breaks when it is down    | Measurement only                                   | -                       |
| Cost to change later           | Low                                                | Low                     |

## Decision

Umami self-hosted on the server, cookieless. Sentry in web, the sync worker and the image processor, scrubbing IPs, search text and bodies. The privacy page names both.

## Consequences

The no-analytics promise on the privacy page is withdrawn and replaced with what is collected.

## Revisit when

Sentry's free tier runs out, or a region requires consent for cookieless counts.

## Notes

- 2026-12-21. How it is carried out. Umami is pinned at 3.5.1 (`ghcr.io/umami-software/umami:3.5.1`) with its own database. It counts one view per route with no cookie and no browser storage, never sends a query, records every not-found page under one fixed route, and gives every view the site's name as its title, never the page's, so no stored title names a collection's user. Removing a name on request gains a second step, deleting that name's views from Umami's database (`docs/ops/removal.md`, run by hand on 2026-12-22). Sentry is hosted in its EU region. The web app uses `@sentry/nextjs` on the server and a lazily loaded `@sentry/browser` client, which reaches Sentry through a same-origin tunnel (`POST /monitoring`) that forwards the envelope alone, so Sentry never receives a visitor's IP. The workers use `@sentry/core` alone instead of `@sentry/node`, which added about 70 MB to each worker image and kept a crashed worker running on a socket Sentry did not answer. One shared package, `@meeplewall/error-report`, scrubs usernames, query strings and a failed query's values in all three apps. The privacy page names both, with Umami's 12 months and Sentry's 30 days.
