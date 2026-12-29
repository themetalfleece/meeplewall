---
title: Provider setup and storage
tags: analytics, provider, consent, cardinality
---

## SDK init quirks

These live in the analytics provider. Each exists for a reason, and each is changed only with a regression test.

**Lazy.** The SDK is loaded with `await import(...)` inside the provider's mount effect, which code-splits it out of the initial bundle and keeps the synchronous init work off first render. Type-only imports keep the type surface out too. There is **no** `window.load` or `readyState` gating, because anything emitted before init is buffered and replayed.

**Buffer then replay, not gate.** The emitter never drops a pre-init emission. It sends each payload through a capped replay buffer: the buffer holds what is sent until it is opened, then replays the held items in order and delivers later ones straight through. This is why call sites do not gate on `ready`.

- Init opens the payload buffer in the same step that stores the SDK instance, before anything that can throw. A repeat init returns the stored instance without reopening it, so a buffer left closed would hold every later event until the cap dropped it.
- Consent-gated signals (exceptions, forwarded logs) sit in their own buffers, opened by the consent upgrade or by init with consent on record.
- A new holding area is another replay buffer, and new per-page state goes in one state object that the test reset rebuilds whole.
- Name the dispatch functions with an `Analytics` prefix, so a forgotten import cannot silently resolve to the DOM global `dispatchEvent`.

**Consent that lands mid-init still upgrades.** Init runs once per page, so a call that finds an init already in flight returns it rather than starting another, and that init keeps the consent it started with. If consent arrives while the SDK chunk is still downloading, attach the consent upgrade to the in-flight init. Without that, nothing upgrades the instance, because the effect has no reason to run again while consent stays granted. The test holds the import open to cover this.

**Product events bypass the SDK's dedupe, per call.** An SDK that drops byte-identical consecutive payloads by default (Faro's global `dedupe` is `true`) is fine for console spam and fatal for product analytics, since opening the same picker twice is exactly the signal wanted. Pass the per-call bypass (`skipDedupe: true` in Faro) on every event and measurement, so the global setting still collapses log spam. Do not "clean this up" into a global `dedupe: false`.

**Console errors go through the log path** where the SDK offers it (`consoleInstrumentation: { consoleErrorAsLog: true }` in Faro), so they carry a level, instead of through the exception path with none.

**Logger entries reach the SDK through one browser sink.** Install it when the provider's module loads, not in an effect: an error boundary's `useEffect` runs before the provider's, so a first-render failure would otherwise miss it.

- Every entry goes to the console, through the SDK's unpatched console once it is up, so console forwarding does not send it a second time.
- `warn` and `error` entries forward once consent is on record. Until then they are held in a replay buffer and replayed with their own timestamps. Lower levels never forward, whatever the console-capture setting says: that setting governs third-party console noise, while a logger `warn` is the app's own record of a dependency failing.
- An `error` entry carrying an `Error` goes as an exception, keeping its stack frames; every other forwarded entry goes as a structured log.
- A bot page, or one with no collector, drops the held entries and stops holding.

**Errors that are never the app's are dropped before they send.** Ignore the browser's `ResizeObserver loop` notice and the detail-less cross-origin `Script error.`, and drop an exception whose top stack frame is a browser extension's script (`chrome-extension://` and the like). Only the top frame counts: an extension further down the stack, under the app's own code, is still the app's error. An exception the app logged itself is never dropped, wherever it was thrown.

**An error boundary logs a server failure at `warn`.** Next hands the browser a plain `Error` with a `digest` in place of a server failure, so its fault cannot be read there; the server already logged it at its fault's level, and the browser logs it at `warn` with the digest so it does not page twice. A client error has no digest and goes through `log.failure`.

**Bot guard.** A bot predicate short-circuits init and forces analytics off, so automation and crawler sessions never boot the SDK, which suppresses its always-on instrumentation too, and never emit events. It keys off `navigator.webdriver === true`, which Playwright, Puppeteer, Selenium and the project's own e2e runs set, plus a narrow crawler and headless user-agent pattern. It returns `false` on the server so SSR is never misclassified. This only matters for JS-executing clients; pure crawlers never load the SDK.

## Storage and cardinality

In a label-indexed store (Loki, for example) where a field lives decides what it costs:

| Layer                                 | When                                                                    | Examples                                    |
| ------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------- |
| Indexed label                         | Small enumerated set, at most dozens of values, filtered by exact match | `app`, `env`, `kind`, `level`               |
| Per-line structured metadata          | High-cardinality field that must surface as a detected field            | `event_name`, `user_id`, browser attributes |
| In the log line, parsed at query time | Dynamic keys not known in advance                                       | one key per event attribute, the release id |

**Never promote a high-cardinality key (a user id, an order id) to an indexed label.** Each distinct value creates a new on-disk stream. This is the textbook cardinality mistake for such a store.

**The build id changes every deploy, so it stays out of the indexed labels** and travels in the line. Check which metadata fields the collector actually keeps before relying on one: a collector can accept an SDK's newer field and silently drop it. As of Alloy v1.20, `faro.receiver` keeps only `name`, `namespace`, `release`, `version` and `environment` from `meta.app` and drops Faro's `gitHash` and `bundleId`, so the build id travels as `meta.app.release`. Recheck when the collector is upgraded.

## Not wired, deliberately

Browser tracing and a separate metrics pipeline are off unless a specific use case appears. Tracing has real costs in bundle size, CORS friction with third-party APIs and per-fetch CPU; metrics are redundant for event counting, since a count over the event stream covers it.

Add either behind the provider's instrumentation allow-list, which the app validates from its env (`.agents/skills/env-config/SKILL.md`).
