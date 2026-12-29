---
title: Access control
tags: security, authentication, authorization, tenancy, csrf
---

## Access control

**A Server Action is a public HTTP endpoint.** Anyone can call it with any arguments, without your form and without your page having rendered. So is a route handler. Check identity and permission inside each one.

**Authenticated is not authorised.** After you know who is calling, check that this record is theirs. The common hole is a handler that takes an `id` from the request and loads it with no owner in the query, so any signed-in user reads or changes any row by changing the id.

- Put the owner or tenant id in the query, from the session, never from the request.
- Use the project's scoping helper named in `SECURITY_MODEL.md`. A query on a scoped table that bypasses it is a finding even when it looks right.
- Check on writes and deletes as well as reads, and on every nested id: the comment's post, the item's order.
- A role check reads the role from the server's session or database, never from a client-supplied field or from user-editable profile metadata.

**A proxy or middleware check is a first filter, not the access control.** Its matcher is a list, and a route outside the list is unprotected. Server Actions are posted to the page's own path, so a matcher that skips a path skips its actions. Every entry point repeats the check close to the data. When a matcher changes, list the routes that matched before and after.

**A layout does not guard its pages.** A check in `layout.tsx` does not rerun on every navigation and does not cover the route handlers or actions beside it. Check in the page, or in the data function the page calls.

**A client-side check is presentation.** Hiding a button, a client route guard and a disabled field protect nothing.

**Cross-site requests.** Server Actions compare Origin with Host. Do not widen `allowedOrigins` to make something work. A cookie-authenticated route handler that changes state has no such check by default: keep mutations off `GET`, and verify the origin with the project's same-origin helper (`.agents/skills/nextjs/SKILL.md`) or a token. Session cookies are `HttpOnly`, `Secure` and `SameSite`.

**Sessions.** Issue a new session id on sign-in and on any change of privilege. End every session of the account on sign-out-everywhere and on a password change. Never write password hashing or token signing by hand: use the auth library or vendor the project chose.

**Fail closed.** When the session lookup or the permission check throws, the request is denied.
