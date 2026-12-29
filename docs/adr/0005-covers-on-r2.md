# 0005. Processed covers on Cloudflare R2

- **Date:** 2026-12-15
- **Status:** accepted

## Context

The image processor writes WebP covers and thumbnails; browsers load them from a public URL.

## Numbers on the day

- Two files per game, about 100 to 300 KB each.
- Free egress matters most.

## Options

|                                | R2                   | Disk on the server           |
| ------------------------------ | -------------------- | ---------------------------- |
| Meets which numbers            | Free egress; S3 API  | Nothing external             |
| Fails or strains which numbers | A Cloudflare account | No CDN; lost with the server |
| New things to operate          | Nothing new          | Nothing new                  |
| Cost at the stated volume      | Cents a month        | None                         |
| What breaks when it is down    | New covers           | Covers                       |
| Cost to change later           | Low                  | Low                          |

## Decision

R2 in production, minio locally, through the S3 API. As found.

## Consequences

Covers are rebuildable from BGG, so R2 holds no backup duty.

## Revisit when

Storage cost passes a few dollars a month.
