---
name: server-reads
description: >-
  Every read of an upstream service runs on the server, behind a cached GET
  route with a deadline. Read before adding a read of a third-party or internal
  upstream, before adding a route under a feature's /api/ mount, and before
  calling a fetcher from a component. Explains the one-file-per-route layout,
  the HTTP connection budget, how a failed read is classified, and why the
  client never holds an upstream endpoint or key.
---

# Server-side reads

The examples use a `checkout` feature mounted at `/api/checkout/*`. Substitute the feature, package scope and helper names from the project's `AGENTS.md`.

## The client never holds an upstream endpoint

Every read of an upstream (a node, a provider API, an internal service) executes on the server, in a GET route handler or a Server Component, so the endpoint and any key stay out of the browser.

- A client-side helper that takes an endpoint URL, or reads one off a config entity to make a call, is a violation. Client gating logic keys off the entity's id.
- Endpoints come from server-only environment variables, never `NEXT_PUBLIC_*`. See `.agents/skills/env-config/SKILL.md`.
- An upstream API client is server-only. Client components reach it only through the cached GET routes.

## Every query field is hostile input

Scanners send values such as `http://169.254.169.254/`, `constructor` and ids that belong to another kind of entity. So:

- **Name an entity by its registry id, never by a raw upstream identifier.** The route resolves the id through the config registry, which refuses anything config does not hold, so the route reads only configured entities with config's own parameters.
- **Tell the endpoint resolver which kind of upstream the read speaks.** A known entity of another kind then fails as a caller error before any request. Without the check, a request built for one protocol reaches a server that speaks another, which can answer HTTP 200 with a body the read misparses.
- **Check an upstream's answer before converting it.** `BigInt` throws an untyped `SyntaxError` on a value it cannot parse, and that logs as an internal fault. Refuse the answer with a typed upstream error first.
- **Build any record looked up by a query value without a prototype.** A plain object resolves `constructor` to an inherited function. A record that crosses to a Client Component must stay a plain object, because React refuses a prototype-free one there, so read it only through accessors that check for an own key.
- **Encode a query value placed in an upstream path with `encodeURIComponent`, and refuse dot segments.** Encoding leaves a bare `.` or `..` as it is, and a URL resolves either as a path step. Do the refusal (`%2e` included) once, in the shared upstream fetch helper, so no read needs its own check. A generated API client may interpolate path parameters unencoded, so encode at the call.
- **Narrow a forwarded field in the route's schema**, so a scanner's value is a `400` here rather than an upstream call.

## Layout

A feature's server reads live together (`features/checkout/src/lib/reads/`): server-only `get*` functions, each resolving its endpoint through one resolver. They reach client components as cacheable GETs through one catch-all mount, `/api/checkout/[...route]`:

```
client.ts          typed client fetchers        browser-safe
apiTransport.ts    shared transport             browser-safe
apiRegistry.ts     server dispatcher            server-only
cachePolicy.ts     per-route cache policy       server-only
cache.ts           the `use cache` seam         server-only
```

If another feature needs a read, extract it to a workspace package at that point, not before.

## One file per route

A route file (`routes/<name>.ts`, `server-only`) declares everything the route needs in one `defineRoute(...)` call:

- its TypeBox query schema, the single source of truth for wire validation and the derived `*Query` type;
- its cache window;
- an optional request-deadline override;
- the handler that runs the read.

`routes/registry.ts` collects them into one map. The dispatcher, the cache-policy resolver and the deadline resolver all read a route's config off that map. There is no separate schema, policy or handler table per concern.

**Adding a read is one new `routes/<name>.ts` and one line in `routes/registry.ts`.** When a client component reads it, add its path to the map in `apiTransport.ts` and its typed fetcher to `client.ts`. Never an `apps/web` edit.

Keep TypeBox schema values out of the browser. They live only in `server-only` route files, and the derived `*Query` type is re-exported type-only from the read's home module so the client fetcher imports it naturally. The transport and client files stay browser-safe: no `server-only`, no TypeBox, only the route-name-to-path map, URL serialization and thin typed fetchers.

## The HTTP connection budget

Chrome allows six connections per origin. A slow GET with no way to cancel starves everything behind it.

- **Every fetcher takes a `signal` and forwards it**, and every TanStack Query call site is `queryFn: ({ signal }) => fetcher(query, { signal })`. The full rule is "Every request is cancellable and bounded" in `.agents/skills/shared-libraries/SKILL.md`.
- **Every server-side read has a deadline.** Route reads race a request backstop, answer `504` when it passes, and the client retries. The backstop sits above the upstream call's own timeout, so it only catches a read whose primitive would otherwise hang, never one legitimately in progress. A route may tighten it in its config.
- **A fan-out applies a deadline per upstream and returns partial results** rather than waiting out the slowest one.
- **Coalesce concurrent reads.** Merge calls that are always made together into one route, and let each cacheable route's short `use cache` window collapse identical same-burst reads into one upstream call. Prefer that over another per-item GET fired in the same burst.
- **Set fetch `priority` hints.** `"high"` on reads the user is looking at, `"low"` on background prefetches, default otherwise, so a freed connection goes to what is visible.

A new route must never be able to hold a browser connection indefinitely for a slow upstream.

## A failed read is classified, never thrown across the cache

**Never let a read throw out of the `use cache` boundary.** Next redacts the error to "An error occurred in the Server Components render" with only a digest, and logs the original a second time as its own multi-line `⨯` error. Catch inside the boundary, hold the failure briefly, and return it as a plain failure value. The caller outside the boundary rethrows it as a typed error carrying the original name, message and stack.

The error's fault (see `.agents/skills/logging/SKILL.md`) decides the HTTP status and the log level, and its `reason` names the specific cause:

- `caller`: the query cannot be read (an unknown entity, a malformed identifier, an upstream `400` or `422` refusing the forwarded query). `400`, logged as info. Scanners send these all day.
- `upstream`: the upstream failed (an error status, an empty or mismatched body, an answer that does not decode, a timeout, unreachable). `502`, logged as a warning. Any timeout reason answers `504`, whether the route deadline or the upstream call's own.
- `internal`: everything else, including a configured entity with no endpoint. `502`, logged as an error.

Rules that follow:

- **The route picks the status by `reason`, never by `instanceof`.** The error crossed a cache boundary as data.
- **A new failure mode gets a typed error, not a message match.**
- **An error thrown inside a nested `use cache` function loses its type in a production build.** Catch it outside that boundary and rethrow the typed error there.
- **A read the browser abandoned is not logged.**
- **Keep log fields low-cardinality.** Name the entity only when it is a configured one, and leave it out of a `caller` failure.
- **A failed read answers `{ error, reason, fault }`.** `error` is a generic message, never the raw error. A query refused before dispatch is `unknown_route` (`404`) or `invalid_query` (`400`), both `caller`.
- **The client fetcher throws one typed error** carrying the status, `reason` and `fault`. An answer with no description, such as a proxy's error page, is `upstream`.
- **The app's `QueryClient` never retries a `caller` fault.** The same query fails the same way.

When a dry-run or estimate endpoint fills in defaults for the caller, pass the values that matter explicitly. Autofilled defaults can have their own limits and can return a "no verdict" answer that the classifier would misread.

## Server Components call the read helper directly

Never self-fetch the app's own `/api/...` URL from a Server Component.

Call the cached read through a typed server-only feature helper and pass the result as client initial data. Put that async component beneath a focused Suspense boundary so a cold upstream or cache miss streams fallback UI rather than delaying the page shell. TanStack Query owns the refreshes in the browser after that.

## Long waits stay on the client

Do not hold a server request open while an operation completes, but for a status stream through `@meeplewall/live-updates` (`src/lib/live/live-updates.ts` in apps/web, ADR 0014). Expose a single-shot status read, and stream the same read beside it (`liveResponse`): the page follows the stream and polls the single read while no stream reaches it.

- **Whatever changes a streamed status announces it** (`@meeplewall/db/changes`), on the transaction that writes it. A change nobody announced still shows, up to 15 seconds late.
- **A message is the whole status.** Never stream a difference, or a lost message leaves the page wrong.

Every client-side wait goes through one shared wait helper (`useStatusPoll`). Never write another poll loop. A module that starts a wait registers the status reader at load, so no app wiring is needed.

## Reference data

Slow-moving shared data such as prices or rates comes from one designated upstream, read through the same seam with a cache window and a default refetch interval. Never call a second provider for the same data from a component: two sources disagree.

## Upstream API clients

- The upstream's contract file (OpenAPI) is the upstream's own export. Never hand-edit it. Re-export it and commit the result, with its version naming the upstream commit so the contract a change was built against is recoverable.
- Generated client code stays out of version control when every task that needs it regenerates it. A hand edit is overwritten on the next run.
- Expose the generated functions directly. When the only configuration is a base URL, a class would wrap one value. Shared HTTP helpers (retry, problem-details parsing) are plain functions in the shared package.
