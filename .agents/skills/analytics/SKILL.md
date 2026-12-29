---
name: analytics
description: >-
  How frontend analytics are emitted, named and stored, and what tracking a
  given change owes. Read before finishing ANY code change, feature work or not,
  since a refactor, rename or file move silently breaks an event that used to
  fire. Also before adding an event, touching a .tracking.ts file, changing the
  analytics provider, or adding an indexed label to the event store. Explains
  the verify-then-adjust obligation, the co-location contract, the two emitter
  patterns and what an event may carry, with rule files for trackers that
  observe state and for the provider's init and storage.
---

# Analytics

Product events go from a browser SDK through a collector into a queryable store (Grafana Faro to Alloy to Loki is one such pipeline). The project's analytics package README holds the pipeline design and query conventions; read it before changing pipeline behaviour.

Analytics runs in every environment, and production is real user traffic. A tracking change, or a broken event, reaches production dashboards on the next deploy.

## Every change carries its tracking

**Every code change, without exception, is finished only once its analytics are.** Not only feature work: a refactor, a rename, a file move and a hook extraction can all silently break an event that used to fire. Tracking is part of the change, never a follow-up, and a feature that ships untracked cannot be measured because nobody comes back for it.

Two obligations, in this order.

### 1. Verify the existing analytics still work

Before anything else, confirm that whatever fired before your change still fires after it, with the same name and the same payload.

This is the obligation people skip, because a broken event looks exactly like a working one from the code. Nothing fails, no test goes red, and the loss only shows up as a flat line on a dashboard weeks later.

Ask it of any code you touched:

- Did a call site move, get renamed, or get wrapped in a new component or hook?
- Did a handler you replaced or inlined carry a tracker?
- Did a component you deleted own the only call site for an event still listed in its catalogue?
- Did a condition change so an event now fires on a path it should not, or stops firing on one it should?

### 2. Add or adjust what the change owes

| The change                                              | What it owes                                                                                   |
| ------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| A new user action, screen or flow                       | A new event in the matching `.tracking.ts`, plus its catalogue entry                           |
| New meaning for an existing action                      | An adjusted payload on the existing event                                                      |
| A renamed or removed event, or a changed attribute type | The change **and** a bump of that event's own `version` in its catalogue                       |
| A new attribute on an existing event                    | The attribute. No version bump; additive changes do not break a query                          |
| A removed feature                                       | Its events removed, so the catalogue does not outlive the code                                 |
| A refactor with no behaviour change                     | No new event, but you still owe step 1: prove the existing ones still fire from their new home |

Three things make a tracking change wrong rather than missing:

- **An event that fires but cannot be found.** The name has to land in the catalogue that declares it, with a TSDoc naming its attributes, or nobody querying the store knows it exists. A name missing from its catalogue is also a type error at the call site.
- **An event that fires twice.** See the state-updater rule below, which is the usual cause.
- **An observer that outlives the user's decision.** See the `state-trackers` rule.

**Never omit this silently.** Plenty of changes genuinely need no new event, and saying so is a normal answer. What is not acceptable is finishing a change without having considered it, because that is indistinguishable in the diff from having considered it and been wrong. State the conclusion in your report to the user either way.

## Co-location is the contract

**Co-locate every analytics call site in a `*.tracking.ts` sibling file. Never call the raw emitter (`useAnalytics()`, `pushEvent(...)`) from feature code.**

Feature files (`*.component.tsx`, `*.hooks.ts`) consume a typed tracker. Payload shaping and event-name strings live in the tracking module.

A grep for the raw emitter outside the analytics package, `*.tracking.ts` files, or a feature's catalogue wrapper (a typed `use<Feature>Analytics` hook that binds the feature's event catalogue) should return zero hits.

Analytics types (event names, tracking context types, tracking hook return shapes) live in `.tracking.ts`, not `.types.ts`.

**Tracking for a shared control belongs to the package that owns the control.** Every surface that hosts it then reports the same events the same way, and the caller only passes what distinguishes it (its `role`, say). What the outcome means for one feature stays in that feature.

## Two emitter patterns

Pick by call-site shape.

**Bundle hook**, for a component with many events. `useCheckoutFormTracking()` returns `{ trackShippingChanged, trackCouponApplied, ... }`. Memoise the returned object on the emitter so dep arrays stay clean.

**Ready-made callback**, for a one-event one-click site. `useTrackOrderDetailBack(target)` returns the click handler directly, so the JSX is `onClick={handleBackClick}` and never an inline arrow, which the project's lint rejects.

## Event names

`<domain>:<name>`, so future feature areas can be added without colliding: `app:` for the shell, then one prefix per feature area (`checkout:`, `search:`).

Name the event in the past tense (`picker_opened`, `detail_action_taken`). A measurement uses an existing domain prefix, never a prefix of its own. One attribute name per concept, so a dashboard can filter every event the same way:

- A concept that appears on many events (which side of a form, which provider served a request) has one attribute name and one value set, on every event that carries it.
- A value that replaced another is `previous<Name>` next to `<name>`.
- A boolean starts with `is` or `has` (`isValid`, `hasSearched`) and is sent as `"true"` / `"false"`.

The full enumerated set is the catalogues: one constant per domain, declared in the package or feature that owns the domain. Each entry's TSDoc lists its attributes, grouped under a comment per flow.

## Versioning is per event

Each event carries its own `version` in the catalogue that declares it. There is no global schema number.

Bump that one event's `version` on any breaking shape change to it: a rename, a removed attribute, a changed attribute type. It is a one-line edit next to the name it describes, and every other event keeps its own version, so one event migrating never invalidates a query over the rest.

**Events are released, so a breaking change bumps.** Dashboards read these payloads, and a query written against the old shape has to be able to tell the two apart. An added attribute keeps the version: an old query ignores it.

Call sites never pass a version. They push by wire name and the provider resolves it against the catalogues and stamps it as a `schemaVersion` attribute. A name in no catalogue ships without the attribute rather than under a wrong number.

## Never emit inside a state updater

**Never call the emitter inside a `setX((previous) => ...)` updater.** React StrictMode, on by default in Next dev, intentionally double-invokes updaters to surface impurities, so the event fires twice in development.

Fire the event **before** the setter, using a ref mirror of the prior state when you need to diff against it.

The ref sync goes in a `useEffect`, never in render: React forbids writing a ref while rendering.

**The router keeps a page it left mounted and hidden** (`.agents/skills/nextjs/SKILL.md`, "Navigation keeps pages mounted"), so an effect that reports a view or an impression runs again on Back. Key the report by what it counts, a visit or a page load, and never by "the effect ran".

## What an event may carry

- **Whether events may be sent before consent is decided per region**, in the specs (`.agents/skills/privacy/SKILL.md`). Where a served region requires opt-in for all measurement, the SDK import itself waits for consent there.
- **Exact amounts never leave the browser.** The provider replaces every configured amount with a bucket for every visitor, consented or not. Consent attaches a persistent visitor id, and an exact amount plus a time can identify a transaction, so consent makes exactness more identifying, not less.
- **Never send what a user typed.** A search field also takes identifiers, and a few typed characters of one can already identify a person while reading like a word, so no pattern can redact it. Report facts about the text instead (whether it looks like an identifier, a result count).

## Rules

Read the one that matches before the change. Each is a file in `rules/<id>.md`:

- `state-trackers` - a tracker that watches state instead of a handler: a deadline, a failed read, an outcome reported once
- `provider-setup` - the SDK's init, buffering, consent and error rules in the analytics provider, and where a field is stored and what that costs

## Catalogue

Check the analytics package's exports before writing tracking plumbing. This section lists each subpath (`@scope/analytics/<name>`) with one line on what it does. It changes with the package, in the format of `shared-libraries`, "Catalogue format". The pieces a typical package has:

- `AnalyticsProvider`: the provider that lazily boots the SDK and stamps every event.
- `useAnalytics`: the raw emitter. Only `*.tracking.ts` files and a catalogue wrapper call it.
- `PageViewTracker`: mount once: emits a visit and a page view per route.
- `RouteNotFoundTracker`: mount on the not-found page, so its page view reports a fixed `/[unmatched]` route and no segment values.
- `useAnalyticsRoute`: the route shape (`/orders/[id]`) derived from `useParams()`, never the concrete pathname.
- `useReportTiming`: report "time until X is ready" once, from a readiness boolean.
- `events` / `metrics`: the shell's event and measurement catalogues, with each entry's `version`.
- `redaction`: the amount bucketing and typed-text helpers.
- `botDetection`: the predicate that keeps automation out of analytics.
- `visitorId`: the persisted anonymous visitor id.

Route redaction (URLs, navigation paths, page-view params) uses the app's one redaction policy, which the server log sink also applies (`.agents/skills/logging/SKILL.md`). Add a route there, never a second redactor.

A not-found mark lands only when the not-found page commits, so a page that calls `notFound()` under a `<Suspense>` can send the skeleton's page view first. Bound such a route's segment with a known-values rule in the redaction policy.
