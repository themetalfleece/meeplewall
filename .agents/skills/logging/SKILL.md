---
name: logging
description: >-
  How and when to log, and what a log line must carry. Read before adding a log
  call, a console call in server code, a catch block that swallows an error, or
  a new failure path in a route handler, server component or shared package.
  Also before changing a log level, the server log sink or instrumentation.ts,
  and before writing or changing a monitor or paging alert on the app's logs.
---

# Logging

Server logs go to a log platform (Datadog, for example), and an error-level line there can page someone. Every rule below follows from that: a line has to be one event, filterable without reading it, and at a level that matches who must act.

The module paths below (`@scope/core/log`, `@scope/core/error`, `@scope/core/http`) are the conventional homes; the project's real ones are in `.agents/skills/shared-libraries/SKILL.md`.

## The call

**Log through `createLogger` from `@scope/core/log`, never `console`.** One logger per component, named for it in kebab case (`orders-api`, `checkout`, `search`); use `child` to bind context a whole module shares, such as the route.

```ts
const log = createLogger("orders-api").child({ route: "order-status" });

log.warn("Order read failed", { reason: "upstream_error", region, error });
```

- **The message is constant.** A log platform groups lines by message, so an id in it turns one pattern into thousands. Everything that varies goes in a field.
- **`reason` is a stable snake_case code** a monitor can filter on: `unknown_region`, `upstream_error`, `timeout`. Name the cause, not the symptom. A site with one failure path may leave it out.
- **`error` is the thrown value, whole.** The sink keeps its stack, its causes and extra fields as the platform's standard error attributes (`error.kind`, `error.message`, `error.stack`). Never pass `String(error)` or `error.message`.
- **Context fields are facets:** `route`, `operation`, `region`, counts. Keep them small and low-cardinality where you can.
- **Classify with a type, not a message match.** See "Errors" below.

The logger is browser-safe. With no sink installed it writes to the console. In the browser the analytics provider installs a sink as soon as its module loads: every entry is written to the console, and `warn` and `error` also go to the frontend observability SDK once consent is on record. Entries logged before the SDK initialises or before consent are held and replayed then. An `error` entry carrying an `Error` goes as an exception, everything else as a structured log. Details: `.agents/skills/analytics/SKILL.md`.

**Lint enforces the call.** The root Biome config bans `console` in every workspace's source (`noConsole`), and in server code a raw `fetch`, `AbortSignal.timeout` and `AbortSignal.any` as well, through an override that lists the server directories. A new server directory (a route, a server read, a `"use cache"` module) goes into that override's `includes` in the same change, or nothing stops a raw `fetch` there. A file that legitimately writes to the console or fetches (a sink, the upstream fetch wrapper, a browser client of the app's own API) says why in a `biome-ignore` comment.

### The two loggers in `apps/web`

- **`@/lib/errors/logger` is the server logger**: `logInfo`, `logWarn` and `logError`, one JSON line each, filtered by `LOG_LEVEL`, which it reads through `@/lib/config/env`. `logWarn` is written when the level is `info` or `warn`; nothing on the server calls it yet, and it is kept on purpose, as the warn level the server's own failure paths log through. Each `logError` then hands its message, error and fields to the reporter `setServerErrorReporter` installs, which is Sentry's when the build has a DSN (`src/lib/errors/error-reporting.ts`, scrubbed by `@meeplewall/error-report`); a reporter that throws loses only that report. So a field such as `username` is safe to log: the scrubber drops it before the report leaves (`.agents/skills/vendor-sentry/SKILL.md`).
- **`@/lib/errors/logger.client` is the browser logger**: `logError` and `logWarn`, the same JSON line on the console, unfiltered, and then handed to the sink `setClientLogSink` registers, with the thrown value whole. With a Sentry DSN, `src/instrumentation-client.ts` registers the browser error reporter's before the page hydrates, which sends `error` entries to Sentry and keeps `warn` entries as breadcrumbs (`.agents/skills/vendor-sentry/SKILL.md`). A log call never throws: a thrown value that cannot become text, a failing console and a failing sink each drop only their part. A failed service worker registration is a `logWarn`, since the browser decides most of them.
- **Client code never reaches `@/lib/config/env` or `@/lib/errors/logger`**, or the bundler ships the server's env module to every browser. Client code reads its build-time values (`turnstileSiteKey`, `isProductionBuild`) from `@/lib/config/env.client`. `src/lib/testing/client-boundary.test.ts` walks the runtime imports from every `"use client"` file and fails on a chain that reaches either module; a type-only import is left out. It also checks that the walk reaches `@/lib/errors/logger.client`, so a resolver that finds nothing cannot pass.

## Errors

**An error on a known failure path extends `AppError` from `@scope/core/error`** and says what it is: a `reason` (the snake_case code above) and a `fault`, who has to act. The fault decides the level, so the catch site does not:

```ts
export class InvoiceStatusError extends AppError {
  readonly reason = "invoice_status";
  readonly fault = "upstream";

  constructor(message: string) {
    super(message);
    this.name = "InvoiceStatusError"; // a literal: production minifies class names
  }
}

log.failure("Invoice read failed", { region, error }); // warn, reason: invoice_status
```

| `fault`    | Level   | A route answers | Who acts                                  |
| ---------- | ------- | --------------- | ----------------------------------------- |
| `caller`   | `info`  | `400`           | nobody: the input could not be used       |
| `upstream` | `warn`  | `502` / `504`   | the dependency, which recovers on its own |
| `internal` | `error` | `502`           | the team: the app or its config is wrong  |

- **When one class covers more than one case, compute `reason` and `fault`** as getters, or set them in the constructor from what the error was given.
- **An upstream's non-2xx answer extends one shared status error** with a policy naming its reason codes. The base reads the fault off the status: a refused key is `internal`, a refused request (400/422 by default) is `caller`, anything else `upstream`. Never write that status table again in a client.
- **A package keeps its own subclasses in `src/error/`**, exported from its `./error` subpath.
- **Read an error by its `reason`, never by `instanceof` a subclass.** Next bundles a shared package once per layer, so `instrumentation.ts` and a route hold different copies of each class. `instanceof AppError` can still hold across them through a `Symbol.for` brand, but `instanceof` a subclass does not.
- **A describe function reads both fields off an `AppError`**, and calls anything else `internal` `unexpected`. It never reads an error's name or message.

**Translate a library's or the platform's error where it is called, never by name.** Check the input before the library sees it, or turn the failure into an `AppError` at the call.

- Validate outside input before a library parses it, so a malformed value throws the app's own `caller` error instead of the library's.
- Send a server request to an upstream through the shared fetch wrapper with a deadline signal (`@scope/core/http`). The signal aborts with a timeout error or an aborted-request error as its reason, and a fetch that got no response rejects with an unreachable error. All three are `upstream`.
- The deadline covers the body too: a `response.json()` it interrupts rejects with the same timeout error.
- A raw `fetch` with `AbortSignal.timeout` rejects with a `DOMException`, which reads as `internal` and would page. A browser wait with a deadline uses the same signal helper.

**Use `log.failure` whenever you log a caught error**, including a read that degrades: the error decides the level, and the record carries both `reason` and `fault`, so a monitor can group by who has to act. Pass `reason` in the fields only to name the step that failed; the level still follows the error. Pick the level yourself only for a line with no error, such as a degrade the code detected.

**The error does not log itself.** The catch site that decides what happens next logs it, once, with the context only it has (`route`, `region`). An error that logged on construction would log every retry, and again at each rethrow.

**A log call never throws.** A sink that fails falls back to the console, and a console that fails drops the entry, so logging a degrade can never turn it into a 500. Do not wrap a log call in `try`.

### A vendor's errors

**A vendor's logger, error callback or thrown errors are mapped to a `reason` and a `fault` in one place**, beside the client that wraps the vendor, and its vendor skill lists that table (`.agents/skills/agent-vendor-skills/SKILL.md`). Each kind the vendor names gets a row: a refused token, a lost connection, a timeout, the vendor's own internal error. A test pins the level for each row. Without the table, every call site picks a level by hand, and two handlers of the same failure disagree.

When you add a catch for a failure that is already handled elsewhere, find the other handlers and give the same failure the same level.

## The level

Pick it by who has to act:

| Level   | When                                                                       | Example                                           |
| ------- | -------------------------------------------------------------------------- | ------------------------------------------------- |
| `error` | The app or its config is wrong and someone must fix it. Each one may page. | a known region with no server endpoint configured |
| `warn`  | A dependency failed or a page degraded, and it recovers on its own.        | an upstream timed out or answered 503             |
| `info`  | Input the app refused, and lifecycle events.                               | a scanner's made-up id, `Server started`          |
| `debug` | Detail for `next dev`. Dropped in production.                              | a cache miss                                      |

A request the browser abandoned is not logged at all. Input from outside (a query string, a pasted id, a value the backend cannot encode) failing validation is `info`, however malformed: it is not the app's bug, and at `error` a scanner pages someone.

## What to log

- **Every catch that degrades instead of rethrowing.** A swallowed error with no log is a failure nobody can see.
- **Every failure answered with a 5xx**, at the level of its cause. A thrown error reaching Next is already logged by `onRequestError`; do not log it again on the way out.
- **A config gap**, the moment it is detected, at `error`.
- **A browser failure the app must fix** (in this project, a box the 3D scene cannot lay out or a title card that threw while painting) at `error`, once, from the catch site's caller, with the id it concerns as a field. A failure the visitor's browser or network decided (no WebGL, a lost context, an image that did not load) is not logged. In `apps/web`, client code logs through `@/lib/errors/logger.client` (see "The two loggers in `apps/web`").
- **A best-effort browser write that failed** at `warn`, once per storage key per page load however often it is tried, naming the key and never the value it was storing: a divider dragged on a full disk would otherwise log on every move. A storage error is a `DOMException`, so pick the level yourself rather than through `log.failure`. In `apps/web` every `localStorage` write logs its refusal through `warnStorageWriteFailed` (`src/lib/errors/storage-write-warning.ts`), a storage that cannot be reached at all (site data blocked) included, at the first write it stops.

**An upstream's verdict on the request is an answer, not a failure:** a validation error it returned, or a "rejected" status recorded on a resource. Do not log it. Log only when no answer came.

**Never log a secret or a server-side upstream URL** (they carry API keys). A user's identifiers and amounts stay out of fields: an error message may still contain one, but do not add them yourself. When an error message has to name an endpoint, name its host (`new URL(url).host`).

**A failed query's bound values never leave the process.** Some drivers and ORMs put them on the error (postgres.js as `parameters`) or in its message and stack (Drizzle's failed-query error), and redaction cannot catch them, since no config names them. The function that describes an error keeps the query text and the cause and drops the values, before the error reaches a log, an error report or a job's stored failure. Here that is `describeError` in both loggers. Next logs what a route throws as it is; here `maskConsoleErrors` (`apps/web/src/lib/errors/logger.ts`) replaces the server's `console.error` with one that drops the values. It is the last guard, not the first, so a route whose queries carry the IP hash logs the failure through `logError` and throws a plain error instead (`startForVisitor` in `apps/web/src/lib/sync/visitor-start.ts`).

**Time upstream calls in the wrapper, not at call sites.** The fetch wrapper measures each call as `{ host, durationMs, status }`, host only, since a provider's key sits in the path or query. An error it rejects with carries that record, and `log.failure` writes it as an `upstream` field, so a slow or failing dependency is a facet. A call slower than a fixed threshold logs at `info` with `reason: slow_upstream`, so a degrading dependency shows before it times out.

## The server sink

On the production server `instrumentation.ts` installs a JSON-line sink. Each record is one line with the level, the logger name, `message`, `reason`, the context fields at the top level, `error.*`, and the deployment as `env` and `version` (the commit). A failed-request record adds the HTTP method, URL, user agent and Next's route fields; never add a cookie, an authorization header or the client IP. Leftover `console` calls, Next's own included, are captured as records too, naming the logger from a leading `[component]`. A `Server started` record marks each instance start, so a rollout shows as a run of them with the new `version`.

- **A failed request's two lines are both logged at its error's fault**: the app's own record (through `log.failure`) and Next's own `⨯` line, which shares its `error.digest`. A captured `console.error` that carries an error takes that error's fault level and writes `fault`; a lower console level is kept as called. So an upstream timeout that escaped a render is a warning on both lines. Anything that is not an `AppError`, a bug or an error Next redacted out of a cache boundary, is an error.
- **Next's crash lines get a constant message.** Next's own `uncaughtException` and `unhandledRejection` listeners write `uncaughtException: <error>`; the sink turns them into constant messages with a `reason`. An unhandled rejection is logged at its fault's level, since Next leaves an unawaited prefetch's failure unhandled. Do not add a `process.on` listener of your own: Next's already logs each one, so a second would log it twice.
- **A line has a maximum size, below the platform's cut-off.** A platform truncates a long log (Datadog at 256 KB, for example), and a cut JSON line no longer parses. A longer record is trimmed: reserved attributes kept, the error's message and stack shortened, the context fields folded into one shortened string, and `truncated: true`. Each string is redacted before it is cut, so a cut cannot leave half a secret.
- **Stacks name source files.** Next's standalone output keeps no source maps of its own, so the image build copies the server chunks' maps into it after `next build`, without `sourcesContent`, and the runner starts Node with `NODE_OPTIONS=--enable-source-maps`.

### Redaction

**The sink redacts with the same algorithm and policy as analytics.** One module owns the algorithm and the app owns one policy, which lists the route rules and the secrets the server config holds.

- **A failed request's URL is redacted by the route rules**, so `/orders/<id>` is logged as `/orders/:id`.
- **Each configured secret is masked in the written line, wherever it shows up:** a URL, a quoted parse error, a stack, a nested field, raw, JSON-escaped or percent-encoded. From a secret URL it takes the user info and every long path segment or query value (the provider key), so the host and route words stay readable.
- **A field named like a credential** (`authorization`, `cookie`, `apiKey`, `privateKey`) is masked whatever its value.
- **Nothing is masked for what it looks like.** A value is masked because config named it, so a new server secret goes into the policy in the same change, and a new route with an identifying param into the route rules, which covers analytics and logs at once.
- **It is a backstop, not permission.** An error message still names an endpoint by its host, and a parse error on a secret never includes the input, since a truncated copy cannot be matched.

Under `next dev` the sink prints coloured, readable lines instead. Tests keep the console. Colour never reaches production: a terminal escape code in a JSON line is noise in a log platform, which colours by level itself.

Next-specific traps (rejected requests it logs as errors, `onRequestError`) are in `.agents/skills/nextjs/SKILL.md`.

## Monitors and paging

Alert on levels and reasons, never on message text.

**A `reason`, a `fault` and a logger name are a monitor's contract.** Renaming or removing one, or moving an error to another fault, can silence an alert with nothing failing in the app. Before you do, search the monitor definitions for it and change the monitor in step. A refactor that moves a catch owes the same check as an analytics event: the line still fires, with the same reason, from its new home.

- **Elevated errors:** error-level count over a short window, grouped by logger name so the alert names the component.
- **By who has to act:** `fault:internal` is the same set as error level for every `log.failure` line; `fault:upstream` grouped by `reason` shows which dependency is failing.
- **Failed requests (5xx):** the failed-request record, grouped by route path.
- **A degraded dependency:** warn level grouped by `reason` with a higher threshold. A warning should not page on its own.
- **A bad release:** compare the error count by `version` after a rollout.
- **A slow dependency:** `reason:slow_upstream` grouped by upstream host, or a p95 of the call duration.

Keep monitors as code next to the rest of the infrastructure, with the paging target in the monitor definition.
