# 0013. The operator backs up the database

- **Date:** 2026-12-22
- **Status:** accepted; supersedes [0009](0009-no-backups.md)

## Context

ADR 0009 took no backups because every row could be rebuilt from BGG. Two things in Postgres cannot: the list of names removed on request, and box shapes and sizes set by hand (`docs/ops/box-corrections.md`).

## Decision

The operator backs the database up where it runs, and keeps each backup for 7 days. Nothing in this repository takes, checks or restores one.

## Consequences

A lost database is restored, not rebuilt from visits. A backup keeps what was deleted after it was taken: a removed collection, an expired IP hash. The privacy page therefore names the 7 days, so another retention changes the page too, and the backups go to private storage, never the public covers bucket. Restoring one taken before a removal brings the collection back, so the removal is run again (`docs/ops/removal.md`).

## Revisit when

A restore fails, or 7 days prove too short.
