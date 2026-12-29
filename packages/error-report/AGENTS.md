# packages/error-report

`@meeplewall/error-report`: what every app sends to Sentry, and what it never sends. `./scrub` holds `scrubEvent` and `scrubBreadcrumb`, the `beforeSend` and `beforeBreadcrumb` of all three apps, and the text scrubbing they share; `./options` holds `errorReportOptions`, the `Sentry.init` options each app spreads, given its DSN, environment and release, and `./dsn` holds `isSentryDsn`, which each app checks its DSN with. `./testing/ingest-stub` is a stand-in for Sentry's ingest on localhost, for every app's tests and apps/web's e2e servers, and for nothing else. `.agents/skills/vendor-sentry/SKILL.md` says how each app wires it in.

## Rules

- **No SDK and no framework.** The package describes events by the fields it reads, so the web app, the browser and the workers share it whatever Sentry SDK each one runs. It reads no `process.env`. Only `src/testing/` uses Node's modules; nothing outside it may, since the browser imports `./options`.
- **A new route whose path carries a username is added to `USERNAME_PATH`** in `src/scrub.ts`, in the same change, with a test.
- **A field the apps log that names a person is added to `DROPPED_KEYS`.** Logging one is still the exception (`logging`).
