---
name: agent-review-lenses
description: >-
  The narrow review passes that run beside the general reviewer: spec
  conformance against the decision record, worst case, server concurrency,
  blast radius, security, interface, accessibility, SEO, performance, privacy
  and internationalisation, and the fix check that reads each round's fixes. Read when choosing which lenses a change needs before a review
  round, and on every pass as the lens-reviewer subagent. Covers the trigger
  for each lens, what a lens reviewer is told, how its findings clear the
  materiality bar, and what it skips that the general reviewer does.
upstream: EveryInc/compound-engineering-plugin
---

# Review lenses

The general reviewer in `.agents/skills/agent-code-review/SKILL.md` reads a whole branch against a broad checklist. A lens reads the same branch for one kind of failure and nothing else. One reader holding one question finds what a checklist line does not.

The `lens-reviewer` subagent runs one lens per spawn. The loop in `.agents/skills/agent-review-loop/SKILL.md` decides when.

A lens reviewer reads code and has no browser. What only the rendered page can show is the `app-inspector` subagent's job, which the loop runs before the lenses, alone.

## The lenses

- `spec-conformance` - the change does what the decision record says, all of it and no more
- `worst-case` - a constructed sequence of events that makes the change fail
- `server-concurrency` - two executions of the same server code interleave and leave wrong state
- `blast-radius` - something outside the diff depended on what the diff changed
- `security-review` - every entry point the diff touches proves who may call it and what it returns
- `interface-review` - changed components and styles against the interface checklist and the generated-looking tells
- `accessibility-review` - every changed control has a name, a keyboard path, managed focus and exposed state
- `seo-review` - every changed public route gives a crawler its content, metadata and the right status
- `performance-review` - what the diff does to a route's largest element, layout stability and bundle, to database queries and indexes, and to caches
- `privacy-review` - every new field, cookie, event and third-party script against the inventory and consent
- `i18n-review` - strings, formats and layout that would break in another locale
- `fix-check` - one round's fixes, read alone for the faults a fix brings in

## Which lenses a change needs

The implementing session picks, from the finished diff. A lens runs when its trigger is in the diff, or when the decision record lists it under Risks.

| Lens                   | Runs when                                                                                                                                                                                                                                                                           |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `spec-conformance`     | A decision record exists for the task (`.agents/skills/agent-intake/SKILL.md`), in the loop over the whole branch, never a slice's.                                                                                                                                                 |
| `worst-case`           | The diff touches money, auth, a write to stored data, a migration, an external call with a side effect, a retry or a queue, or a check that gates something (CI, a test helper, a mock).                                                                                            |
| `server-concurrency`   | The diff adds or changes a Server Action, a mutating route handler, a webhook handler, a job, a read followed by a write, a counter, a uniqueness assumption, or cache invalidation.                                                                                                |
| `blast-radius`         | The diff changes or removes an export, a shared component, a layout, a middleware or proxy matcher, a schema, a config field, an env var, a cache tag, an event, or deletes a file other code could reach.                                                                          |
| `security-review`      | The diff adds or changes a Server Action, a route handler, a page or layout that reads user data, a proxy or middleware file, a query on stored user data, a cached read, an env var, a webhook, an upload, or a fetch of a URL a user influences.                                  |
| `interface-review`     | The diff changes a component, a page's markup, a stylesheet or a design token.                                                                                                                                                                                                      |
| `accessibility-review` | The diff adds or changes an interactive element, a form, an overlay, navigation, media, or page structure.                                                                                                                                                                          |
| `seo-review`           | The diff adds or changes a route reachable without signing in, its metadata, its URL, a redirect, the sitemap or the robots file, or adds a private route.                                                                                                                          |
| `performance-review`   | The diff adds or changes a public route, an image or font above the fold, a third-party script, a dependency imported by client code, a `"use client"` boundary, a database query, a table or an index, a cached read, a cache header, or a write to something a cached page shows. |
| `privacy-review`       | The diff adds a field or input holding personal data, a cookie or browser storage, an analytics event, a third-party script or embed, or changes sign-up, sign-out, deletion or consent.                                                                                            |
| `i18n-review`          | The diff adds a user-facing string, formats a date, number or amount, sorts text, or writes CSS with a physical direction. With several locales, also a new route, metadata or email.                                                                                               |

`fix-check` has no trigger in the diff. The loop runs it after every round's fixes, on the changed lines alone.

When no trigger matches, no lens runs. Say so in the final report, with the reason, in one line. Do not run a lens to look thorough: each one costs a subagent and can cost a fix round.

When unsure whether a trigger matches, run the lens.

## What a lens reviewer is told

The same message as the reviewer gets (`.agents/skills/agent-review-loop/SKILL.md`, "What the reviewer is told"), plus one sentence: `Lens: <lens id>.` A change read by area adds `Paths: <directories>.` `fix-check`, and `blast-radius` in a round after a fix, get `Lines: <file:start-end, ...>.`, the lines the fixes changed. The `spec-conformance` lens gets one more: `Decision record: <absolute path>.` For a milestone that is the map and its task files. It is the one reader that knows what the change is for, and it gets that from the record, never from the implementing session's own account.

## How a lens reviews

A lens reviewer follows `agent-code-review` for the base branch, the full working-tree diff, reading changed files in full, the materiality bar and the findings format. Then it differs in three ways:

- **It reads its own rule file first** and reports only what that lens covers. A bug outside the lens goes under "Follow-ups" in one line, so the general reviewer's ground is not reviewed twice.
- **It reads past the diff.** Callers, consumers and the other code paths that touch the same state are the subject of every lens.
- **It runs no gate and no built-in review command**, and adds `**Lens:** <id>` under the scope line of the findings format.

## Materiality for a lens

The bar in `agent-code-review` holds here without change, and a lens is where it is easiest to break. "What if this were called concurrently" is not a finding when nothing calls it concurrently.

**A lens finding names the trigger that exists.** For a race, name the two callers or the one caller that can run twice, and write the interleaving step by step. For a worst case, name each step and the line it reaches. For a broken dependant, quote the surviving line that depends on what changed.

Some triggers always exist and need no further proof: a Server Action or route handler is a public endpoint and any client can call it twice at once, a webhook is redelivered, and a serverless function runs as several instances.

That a trigger exists does not make its outcome material. Say what the interleaving or the sequence leaves behind: wrong or lost stored data, money moved or someone reaching what they should not is a finding, and one request answered with an error is a follow-up.

A scenario with a step you cannot find in the code is not a finding. A lens that finds nothing returns a clean pass and says what it traced.

Each rule file names the skill behind it. `interface-review` also uses Emil's review skills, whichever set this checkout has (`.agents/skills/ui-emil/SKILL.md`).
