---
title: Data exposure
tags: security, rsc, caching, secrets, logging, personal-data
---

## Data exposure

### Across the server and client boundary

**Every prop passed to a `"use client"` component is sent to the browser in full**, whether or not the component renders it. Passing a whole database row to show a name ships the row.

- Select the fields the screen needs in the query, or map to a narrow object before the boundary. Never pass an ORM record through.
- The same holds for what an action or route handler returns, and for the error it throws.
- Mark modules that touch the database or a secret with `server-only`, so importing one from client code fails the build.
- **`.bind()` arguments on a Server Action are visible to the client and can be changed by it.** Closed-over values are encrypted, bound ones are not. Never bind a secret, and treat a bound id as untrusted input.

### Into a shared cache

**A cached read that depends on who is asking is a cross-user leak** unless the user is part of the key and the cache is private.

- Look at every cache directive, cached function, cached fetch, revalidation setting and static export the change touches, and ask whether its result differs per user. The API names for these change between framework versions: read the installed docs (`.agents/skills/nextjs/SKILL.md`).
- A change that removes a read of the request, such as cookies or headers, can change how the route is rendered and cached. Check the build output for the route.
- A `GET` route handler that returns user data sets `Cache-Control: no-store` or `private`.

### Through the environment

A `NEXT_PUBLIC_` variable is in the browser bundle. Nothing secret takes that prefix, and a value that was once shipped under it is leaked for good: rotate it. `.agents/skills/env-config/SKILL.md` has the rest.

### Into logs, errors and analytics

- Never log a token, a cookie, an `Authorization` header, a password, or a field `SECURITY_MODEL.md` lists as personal data. `.agents/skills/logging/SKILL.md` owns what a log line may carry, user identifiers included.
- An error returned to the client says what the user can do. It holds no stack, query, file path or upstream response.
- An analytics event carries no personal data beyond what the model allows for that destination.

When a change adds a field that holds personal data, add it to `SECURITY_MODEL.md` and check each of the four places above for it.
