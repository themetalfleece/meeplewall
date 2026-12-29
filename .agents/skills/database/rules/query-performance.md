---
title: Query performance
tags: database, postgres, index, query, n+1, pagination, explain
---

## Query performance

Read this before writing a query, a list, a job that sweeps a table, or an index. Checked against the PostgreSQL 19 docs.

**In short:** ask for less, in fewer statements, through an index the plan really uses, and with a limit on everything. A cache comes after that, never instead of it (`.agents/skills/caching/SKILL.md`): it hides a slow query from everyone but the visitor who misses.

### Fewer statements

- **No query inside a loop, a `map` or a per-row component.** Twenty cards that each read their own venue are twenty round trips. Load the set with a join, or one query with all the ids (`= any($1)`), and group the rows in code. A resolver, a proxy check and a link prefetch count too: a check that costs one query runs once per link the page shows.
- **Count statements, not only milliseconds.** The local database answers in under a millisecond, and the deployed one adds a network trip to each. A test of a list asserts the same number of statements for 1 row and for 20.
- **Independent reads run together**, on separate connections. Do not fan out more reads than the pool can spare: one request that takes every connection makes the others wait. Inside a transaction there is one connection, so statements queue anyway.
- **Read once per request.** Two components that need the same row share one read (`react-performance`, `server-cache-react`).
- **Write in sets.** One multi-row insert or `update ... from`, in chunks when the list has no fixed bound: a Postgres statement takes at most 65,535 bound values, and an insert binds one per column of each row. Pass ids as one array.

### Less data

- **Name the columns.** `select *`, or an ORM's default, also fetches the long text and JSON a list never shows, and rules out an index-only scan.
- **Every list has a limit**, applied in SQL and not after the rows arrive. An export or a job reads in batches.
- **Page by key, not by offset**, when a list can grow: `where (starts_at, id) > ($1, $2) order by starts_at, id limit 21`. The rows an `OFFSET` skips are still computed, so page 500 costs 500 pages. An offset is fine where the depth is capped. Either way the order ends in a unique column, or rows repeat and vanish between pages.
- **Count only when the number is shown.** To know whether there is more, read one row past the page. To know whether any exists, use `exists`.

### Indexes

- **Write the index with the query that needs it, in the same change**, and name that query in the change. An index with no reader is a cost on every write.
- **Column order: the columns compared with `=`, then the one that is ranged or sorted.** An index on `(organizer_id, starts_at)` serves one organizer's upcoming dates already sorted. It serves a query on `starts_at` alone poorly: Postgres can skip through the first column only when that column has few distinct values.
- **Index the referencing column of a foreign key.** Postgres does not do it for you, and each delete of a parent row, or `on delete set null`, then reads the whole child table with locks held. A partial index does not serve that check unless its only condition is that the column is not null.
- **A partial index serves only a query whose `where` implies its condition**, decided when the query is planned. A condition passed as a parameter does not match. It suits a small, busy part of a table: queued jobs, active rows.
- **An index on an expression needs the query to spell the same expression.** Keep the two in one helper.
- **An index on the plain column cannot serve a computed one.** `'email:' || log.id::text = jobs.key` reads the whole log. Turn it round, so the bare column is compared: `log.id = case when jobs.key ~ '^email:[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then substr(jobs.key, 7)::uuid end`. The `case` is needed: a cast throws on a value of another shape, and Postgres may run it before the filter elsewhere in the query that would have left that row out. The same goes for `lower(name)`, `date(created_at)` and `coalesce(a, b)`: compare a range on the bare column, or index the expression.
- **`or` across different columns often reads the whole table**, and so does an `exists` inside an `or`. Split it into a `union`, give each branch its index, or store the one value the query wants to filter by, such as a `cleanup_at` set when the row is spent.
- **A search inside text (`like '%word%'`) needs a trigram or a full-text index.** A B-tree does not serve it.
- **Building one on a large table is not a boot migration** (`database`, "Migration rules"). A plain build blocks writes. `create index concurrently` does not, cannot run in a transaction, and when it fails leaves an invalid index that still costs writes: drop it and build again.

### Prove it with the plan

**A claim that a query is fast, or that an index helps, is made from `explain (analyze, buffers)`** on a table of the size expected in a year, not on a seed of ten rows. On a tiny table Postgres reads the whole table whatever indexes exist, so neither a sequential scan nor its absence proves anything there. Fill a throwaway database with generated rows, run `analyze`, then compare.

- `explain analyze` runs the statement. Wrap one that writes in `begin` and `rollback`.
- Look for a sequential scan of a growing table, many rows removed by a filter, a sort that spills to disk, an inner step with a high `loops`, and an estimated row count far from the real one.
- A sequential scan is right when the query wants most of the table, or the table is small and stays small. Say which.
- **Guard a query that matters with a test that counts scans, not time**: `pg_stat_xact_user_tables` read before and after the statement, in one transaction. A time limit in a test fails on a busy machine.

### Work that repeats

A query run every few minutes, or in every batch, is multiplied by its schedule.

- **Each batch goes through an index.** A clean-up that scans the table to find 1,000 rows, and loops, reads the table once per thousand. Rows it can never finish must leave its condition, or it reads them forever.
- **Tables that only grow** (logs, events, tokens, spent jobs) have a retention rule and an index that serves it.
- **A clean-up on a request's path skips locked rows** (`for update skip locked`), so requests do not queue behind each other for the same expired rows.
- **Keep transactions short**: no network call inside one.
- **A read a person waits on has one deadline for all its statements.** A statement timeout bounds each one, so ten statements can take ten times as long.

### In production

`pg_stat_statements` (it must be in `shared_preload_libraries`) ranks statements by `total_exec_time`. Start there: a 5 ms query called a million times costs more than one slow report. `pg_stat_user_tables` shows tables with a high `seq_tup_read`, and `pg_stat_user_indexes` shows indexes nothing has used since the statistics were last reset. One that backs a unique constraint or a foreign key stays, whatever its count.
