---
title: Server concurrency
tags: review, races, idempotency, transactions
---

## Server concurrency

Assume every piece of server code in the diff runs twice at the same moment, in two processes, for the same user and the same row. Find the interleaving that leaves wrong state.

For each mutating entry point the diff adds or changes, write down who can call it and whether two calls can overlap. Then check the list below.

### Entry points run more than once

- **A Server Action or route handler is a public endpoint.** A double click, two tabs, a retried request or a script calls it twice. Disabling the button in the client does not count.
- **A webhook is delivered again**, and out of order. The handler needs a stored event id or an operation that is safe to repeat.
- **A job or cron run overlaps the previous one** when it runs long.
- **A serverless function has several instances.** A module-level variable is not shared between them and not reset between requests on one. It is neither a lock nor a cache of record.

### Read, then write

- **Check then act.** A read that decides (balance, stock, "does this exist", "is this slug free") followed by a write, with no transaction and row lock, no unique constraint, and no conditional update. Two calls both pass the check.
- **Read, modify, write back.** A counter or a JSON field updated from a value read earlier. Use an atomic update in the database.
- **Uniqueness enforced only in code.** It needs a constraint, and the code needs to handle the constraint's error.
- **A transaction that does not cover the whole decision**, or an external call made inside one that is then rolled back.

### Several writes that belong together

- A database write and an external call (a charge, an email, a third-party API) where the second can fail after the first has happened. Say what state is left and what repeats on retry.
- Idempotency: a retried request must not create a second order, charge or message. Look for the key and for where it is stored.

### Cache and UI against server truth

- **Invalidation order.** A cache invalidation called before the write commits, or not called on a path that also writes. A reader between the two repopulates the cache with the old value.
- **A cached read that depends on the user**, shared across users.
- **Optimistic UI** that is never reconciled when the server rejects or returns a different value, and two optimistic updates resolving out of order.
- **Work deferred until after the response** that reads state the response already changed, or that is lost when the function is frozen.

Check the semantics of any caching or invalidation API against the installed version's docs (`.agents/skills/nextjs/SKILL.md`) before calling a use of it wrong.

### What to leave

Client-only state races with no server effect, and performance. A finding here writes the interleaving as numbered steps naming both executions, and names the wrong end state.
