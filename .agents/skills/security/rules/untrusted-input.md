---
title: Untrusted input
tags: security, validation, injection, ssrf, redirects, uploads, webhooks
---

## Untrusted input

**A TypeScript type on an action's parameter validates nothing.** The arguments of a Server Action, a request body, `params`, `searchParams`, headers, cookies, form data, a webhook payload and anything read back from a third party arrive as whatever the sender chose.

- Parse every entry point's input with a schema at the top, and reject what does not parse. Bound lengths, counts and numeric ranges, not only shapes.
- Validate an id's format, then still check ownership (`access-control`).
- Drop fields the schema does not name. Spreading request data into an update lets a caller set `role` or `ownerId`.

### Where input becomes something else

- **A query.** Parameterised queries or the ORM's builder only. No string-built SQL, and no user value as a column name, a sort key or a raw fragment without an allow-list.
- **Markup.** React escapes text. It does not make safe `dangerouslySetInnerHTML`, an `href` or `src` taken from a user (`javascript:` URLs), or markdown rendered to HTML. Sanitise or allow-list each.
- **An outbound request.** A URL a user influences, fetched from the server, reaches your internal network and the cloud metadata address. Allow-list the hosts, refuse private and link-local ranges after resolving the name, connect to the address you checked and not to a second lookup of the name, and check every redirect hop the same way. This includes image, preview and import-from-URL features.
- **A redirect.** A `next` or `returnTo` parameter is checked to be a same-site path before use. Its tests include `//host`, `/\host`, a dot segment before a double slash (`/./`, `/../`), percent-encoded slashes and backslashes, and a mixed-case scheme. Each must come out as a path on this site or be refused. A link or redirect that sends the user on keeps the intent parameters they arrived with, such as `returnTo`.
- **A hand-written pattern.** A regex that validates, parses or redacts ships with a table of real and adversarial samples: trailing punctuation, ports and `::` in addresses, stack frames, long tokens, percent-encoding, empty input, emoji, bidirectional and invisible characters. It has no nested quantifiers, which scan in quadratic time on a long input. Prefer a library where one exists.
- **An absolute URL built from the request.** Do not build links for emails or redirects from the `Host` or `X-Forwarded-Host` header. Use the configured origin.
- **A file path.** Never join user input into a path. Resolve and confirm it stays under the intended directory.
- **A shell or `eval`.** Do not.

### Uploads

Enforce the size limit while reading the body, and stop at the limit. A declared length is the sender's claim and is absent on a chunked upload, so it is only good for an early reject. Check the type by content, not by extension or the client's `Content-Type`. Store under a name you generate, outside anything served as code, and serve from a separate origin or with `Content-Disposition: attachment` when the type could run in a browser.

### Webhooks

Verify the signature over the raw body before parsing it, with a constant-time compare, and reject old timestamps. Then treat the payload as input like any other. Handle redelivery (`server-concurrency` in `.agents/skills/agent-review-lenses/SKILL.md`).
