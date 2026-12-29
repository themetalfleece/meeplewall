---
title: Prove every entry point
tags: security, server-actions, route-handlers, review
---

## Prove every entry point

List every entry point the change adds or touches, and fill one row for each. An entry point is anything a browser or another system can reach:

- every exported function in a `"use server"` file, and every inline `"use server"` function
- every method exported from a `route.ts`
- every `page.tsx` and `layout.tsx` that reads data for a signed-in user
- every webhook, cron and job handler
- the proxy or middleware file, when its matcher or logic changes

Find them by searching the diff and the files it touches, not from memory. A helper that an action calls is not an entry point. An exported function in a `"use server"` file is one even if nothing in the app calls it.

| Entry point              | Who may call it | Identity checked at | Ownership checked at | Input validated at | Rate limit  | Returns                           |
| ------------------------ | --------------- | ------------------- | -------------------- | ------------------ | ----------- | --------------------------------- |
| `updateInvoice` (action) | invoice owner   | `file:line`         | `file:line`          | `file:line`        | `file:line` | `file:line` of the type sent back |

Rules for the cells:

- **A cell holds a `file:line` or the word `none` with a reason.** "Handled by the proxy", "the UI hides it" and "only called from our form" are not reasons. "Public by design, see decision record" is.
- **Identity** is where the session is read and rejected on the server, inside the entry point or a wrapper it cannot skip.
- **Ownership** is where the row is tied to the caller: the owner or tenant id in the query itself, or a check on the loaded row before use. An id that came from the client proves nothing.
- **Returns** names what leaves the server. Check it holds no field the caller may not see.
- **An empty cell is a finding** until it is filled or justified.

A cell you cannot fill because the answer is a product decision goes to the user as a question.
