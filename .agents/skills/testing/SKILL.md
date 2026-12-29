---
name: testing
description: >-
  Vitest conventions, what must be covered, how to mock, and the rules for the
  browser suite and for a suite that reads live dependencies. Read before writing or changing a
  test, before adding an exported function that needs coverage, and before
  touching an e2e suite. Explains why a live test must never pass by doing nothing,
  why its fixtures come from the config registry, why unit tests read a frozen
  copy of volatile config, and which of `test:e2e`, `test:e2e:all` and
  `test:live` a test belongs to.
---

# Testing

Framework is Vitest. Config lives in `vitest.config.mts`. Where the UI package imports `.svg` files as components, every config whose tests can reach it adds the shared SVGR plugin from `test-setup/`, or any `.svg` import fails to parse.

## What must be covered

All utility functions, helpers, data-fetching logic and pure hooks need thorough unit tests. Every exported function in `lib/**/*.ts`, `.data.ts` and `.hooks.ts` files must be covered.

**Do not test code with no logic.** A file that only renders markup or re-exports an asset, such as an SVG component or a static layout, gets no test and no `.types.ts` of its own. Add a test only when there is a branch, a computation or a contract to break.

**A component test finds elements by role and accessible name**, the way a user does, never by class name or test id. The test then checks accessibility as well (`.agents/skills/accessibility/SKILL.md`).

Tests live next to the file they cover with a `.test.ts` suffix: `money.ts` becomes `money.test.ts`, `CheckoutForm.hooks.ts` becomes `CheckoutForm.hooks.test.ts`.

`.spec.ts` is reserved for tests. Never use it as a home for computation you moved out of a component.

## Structure

Use `describe` blocks grouped by function or class, with `it` descriptions that state the expected behaviour.

Mock external dependencies (`fetch`, env vars) with `vi.spyOn` or `vi.mock`, and always restore mocks in `afterEach`.

**Package config goes through the test fixtures, never `process.env` or `vi.stubEnv`.** A shared package reads its settings from a config module the app supplies, not from the environment. In tests a fixture stands in for that module and resets before every test, and a test changes a setting through the fixture's patch helper. A stub on `process.env` silently changes nothing, because no package reads it. Import the patch helper from the test-only specifier, never from the production one, which is typed against the package's contract and has no patch helpers. A test of the app's own config modules is the exception: it stubs the env and re-imports the module. See `.agents/skills/env-config/SKILL.md`.

**Never isolate module state with `vi.resetModules()` and a dynamic `import()`.** Each test then pays a cold import of the module's whole graph, which passes alone and times out (5s) under the parallel `pnpm test`. Hand the state to the code instead: a React context whose default is the module-level instance, which a test overrides with a fresh one.

**A test waits for what the code waits for, never a fixed time alone.** A fixed wait loses its race against the code's own frame or timer chain under the parallel `pnpm test`: wait for a frame and a task queued after the code queued its own.

**In apps/web, `src/lib` tests mock `@meeplewall/db/*`, `next/cache` and `next/server`, and hook tests render with `react-dom/client` in jsdom.**

**Edge cases are mandatory.** Zero and empty inputs, missing data, error paths, boundary conditions. Not just the happy path.

**A step that leaves a transition suspended runs in an awaited `act`.** A synchronous `act` around an event whose transition suspends on a promise leaves React waiting inside that scope ("A component suspended inside an `act` scope"), and a later update, such as a timer's, never renders, so the DOM keeps the old tree and the test reads a stale page. Dispatch such an event inside `await act(async () => ...)`.

**A window listener that must not miss an event is added once, not on every render.** A listener an effect with no dependency list puts back on each render is taken off and added again when an earlier listener for the same event redraws the page, as Next's router does on `popstate`, and the event then reaches neither. Keep the handler in `useEffectEvent` and add the listener in an effect with `[]`. A test proves it with an earlier listener that redraws through `flushSync` before the page's own.

**Something the visitor must never see a frame of happens in a layout effect, and its test reads the DOM from a later sibling's layout effect.** A passive effect after a transition's commit can run after a paint, so focus rests on the page for a frame; a probe rendered after the component, whose `useLayoutEffect` records the DOM, runs before any passive effect and fails without the move. On a first mount a parent host element's ref is not set yet when a child's layout effect runs, so the child reaches it through an element of its own (`closest`). A route `<Activity>` the router hides runs the effects' cleanups but keeps the state, so state that says a scene has loaded is reset in a cleanup, and a test hides and shows the `<Activity>` to prove it.

## Shared test setup

Shims every package needs live in one root directory (`test-setup/`), and every Vitest config wires them in. Do not repeat one per package or per test.

**Alias `server-only` to an empty module in every Vitest config.** Vitest runs in plain Node without Next's `react-server` condition, so the real `server-only` package throws on import and no server module could be tested. The shim is a file holding `export {};`. Production builds still get the real guard through Next.

**Install jsdom polyfills from a `setupFiles` entry, never inside a test.** jsdom implements neither `window.matchMedia` nor `ResizeObserver`. Third-party code reads them while its module is evaluated or on mount, so a stub set in `beforeEach` runs after the import has already thrown. A setup file runs before any test module is loaded. Guard each polyfill with a `typeof` check so it fills only what is missing, and keep it a no-op: jsdom performs no layout, so there is never a resize or a media change to report.

**An integration test that needs a real service runs only when the service answers.** It reads no env var: it connects to the compose service at the address a test fixture names (`COMPOSE_DATABASE_URL`, `COMPOSE_STORAGE_OPTIONS`; `.agents/skills/env-config/SKILL.md`, "Only apps have env files") and wraps the suite in `describe.skipIf`. `pnpm test` then passes on a machine with no database, and CI's unit-test job starts the same compose services, so the real queries still run on every PR. Under `CI` an unreachable service fails the suite instead of skipping it. See `.agents/skills/database/SKILL.md`.

**A project that supports several database versions** gives its integration script a switch for one version, named here or in the root `AGENTS.md`. The round check uses the newest, and every version runs when the schema or SQL changes and in the full run (`agent-review-loop`).

## Unit tests and volatile production config

When production config changes often for reasons that have nothing to do with code (a listing, a catalogue, a set of supported regions), unit tests run against a frozen copy of it, for example `features/<feature>/vitest-fixtures/<config>.json`, aliased in that feature's `vitest.config.mts`.

Tests name concrete entries from the config. Without the frozen copy, every listing change (an entry removed, a new one added) rewrites tests that were not about the listing at all.

- **A listing change edits the production config and the tests that state facts about it**, which live with the config's own package. It edits nothing in the features.
- **Do not refresh the copy to follow the listing.** Refresh it only when a test needs a config _shape_ the copy lacks, such as a new field, and keep its existing entries intact when you do.
- **Validate the copy against the schema** in the same command that validates the production file, so a schema change that breaks the copy fails there first.

A feature test that asserts a fact about the live listing belongs with the config's own package, or in the live suite, which still reads the real file.

## Proving a test can fail

A test that never went red proves nothing. This holds for every new test, not only a regression test: break the line it covers, or flip the fix off, confirm it fails, then restore the code. A test cited in a spec's "Proved by" gets the same check.

- **Assert the exact value.** A substring match that a neighbour also passes ("8 spots" inside "18 spots"), an assertion that is always true, or a stub that returns the expected value proves nothing.
- **Test the wiring, not only the helper.** When a pure function decides something and a hook, route or job calls it, one test drives the caller. A test of the pure function alone passes when the call is deleted.
- **Test at the level the criterion names.** A criterion about what a person sees, or about a cache being expired, is proved by a test that observes that, not by a unit test with the layer below mocked.
- **A test of a boundary has a case on each side of it**: empty, exactly the maximum, one past it.

Pair every stop-assertion with a keeps-going control, so the test distinguishes "the guard fired" from "nothing ran at all".

## Three end-to-end commands

| Command             | Runs                                            | When                                             |
| ------------------- | ----------------------------------------------- | ------------------------------------------------ |
| `pnpm test:e2e`     | the browser suite in Chromium                   | with the specs the change reaches; whole, rarely |
| `pnpm test:e2e:all` | that, and four spec files in Firefox | the full run of a whole milestone, by hand       |
| `pnpm test:live`    | the suites that read live upstream services     | on purpose, by hand: no workflow runs it         |

**The browser suite is hermetic.** It drives a production build against services the run itself starts. The shared `test` fixture's browser context aborts every request to another host and fails the test naming the URL, and a third-party script the page needs is answered with a stand-in. A suite that reaches the internet fails on someone else's outage. Every spec imports `test` from that fixture, never from `@playwright/test`.

**A stand-in still answers when the context is offline.** `route.fulfill` needs no network, so a spec of the offline case aborts the third-party script itself, or it proves a path no visitor takes.

**On a busy machine, pass `--workers=5`.** With the default ten, a few pages miss the five seconds they have to hydrate, others each run. A database suite also skips itself when Postgres does not answer in time, so read the skipped count.

## Live suites

A suite that reads live upstream services holds **only** networked assertions. It lives in its own directory (for example `features/<feature>/src/lib/e2e/`), has a Vitest config of its own that the default config excludes, and runs against whichever environment the project's environment variable selects.

**It is opt-in: never part of `pnpm test`, the gate or a turbo task.** A token sitting in `.env.local` must not turn every run into requests against a rate-limited service.

Anything assertable without the network belongs in a plain `.test.ts`, where it runs on every commit.

**Fixtures come from the project's config registry, never literals.** A fixtures module resolves the ids, endpoints and entries for the active environment from the same config the app reads, so a config change that would break the app fails the suite instead of leaving it green against stale values.

That has two consequences worth knowing. Adding an entry to config extends coverage with no test edit. Deprecating one withdraws it: build the fixture list with the same "is this entry active" predicate the app uses, so an entry kept in config only to read historical records stops being held to live assertions the app no longer depends on.

An override that the registry cannot express is a named constant in the fixtures module with a comment stating why. Keep these to the documented few.

**A live test must never pass by doing nothing.** A missing prerequisite (an unfunded test account, an entry the environment does not have) uses `it.skip` so it reports as skipped. Never `return` early from a test body: Vitest counts that as a pass.

## The gate

The commands are in the project's root `AGENTS.md`, and all must pass before a task is finished. Lint allows no warnings (`biome lint --error-on-warnings .`). Never pipe a gate command: the pipe's exit code hides the failure.

## Browser end-to-end tests: only what the change reaches, the whole suite rarely

The whole suite takes the better part of an hour, more in every engine, and most of it proves again what the change could not have touched. So a run is aimed at the change:

- **While building, and at the end of a task or a sub-milestone**: `pnpm test:e2e <spec files>`, the specs that open what the change renders or drive a flow through it, in the repository's default browser project, named here or in the root `AGENTS.md`. Never bare `pnpm test:e2e`. The `round-check` rule of `agent-review-loop` says how to find the specs and when a project for another width, scheme or engine is added.
- **The whole suite, in every engine the project supports** (`pnpm test:e2e:all`), belongs to the full run. The same rule lists the few times it is due and says why a failure never repeats it.
- **Keep the specs easy to aim at**: one route or flow to a file, named after it, so a search for the route finds it.
- A spec that names supported browsers is proved in one engine between milestones. Say so in its proof row, and name the broad run as what proves the rest.

## Focus after an async action

**After every async action that leaves the person on the page, an e2e test asserts focus was kept**: a search answering, an add sent and finished, a refused save, Enter in a field. Not after a navigation, where focus starting on the page is right. Disabling the focused control while a request runs drops focus to the body, and it does so only at the next rendering update, up to a few hundred milliseconds later in some engines, so a single `toBeFocused` straight after the action misses it.

Give the suite one helper every such test calls, such as `expectFocusKept(page, "<what just happened>")` in the suite's helpers. It reads `document.activeElement` every 25 ms or so for about 300 ms, from the test's own clock so a page clock the test installed does not stop it, and fails, naming the action, if focus is the body or nothing at any read. The rule it proves is in `.agents/skills/accessibility/SKILL.md`, "Known requirements, listed before building".

Chromium differs from jsdom in two ways that hide focus bugs. It runs microtasks after each listener of a native event, so a React store listener earlier in the list re-renders, commits and runs effect cleanups before later listeners run; a listener set up in an effect can be removed before it is called. And it fires blur and focusout when the focused element is removed, which jsdom does not. A jsdom test of either dispatches listener by listener with a task between them, outside `act`, and fires blur itself before the removal.

Playwright's aria snapshot (`ariaSnapshot`, `toMatchAriaSnapshot`) prints `[pressed]` only when it is true and leaves out `pressed=false`, so a toggle that reads as having no `aria-pressed` may have it set to false. Check a toggle's state with the browser's accessibility tree (Chromium's `Accessibility.getFullAXTree` over CDP) or an attribute assertion, `toHaveAttribute("aria-pressed", "false")`.

A Postgres refusal surfaces as a `DrizzleQueryError` whose `cause` carries `constraint`, so a test proves which check fired with `rejects.toThrow(expect.objectContaining({ cause: expect.objectContaining({ constraint: "<name>" }) }))`.

React puts focus back, after a commit, on the element that held it before the commit if that element is still in the page. A focus move made in the commit's mutation phase, such as a layout-effect cleanup, holds only when the previously focused element was removed, so a jsdom test that focuses an unrelated element cannot prove a guard against stealing focus.

To land an event between a commit and its passive effects in jsdom, dispatch it from a child's layout effect, as `FakeGameBox`'s `mocks.afterCommit` does; React flushes the pending effects before the re-render the event schedules, as Chromium does.

jsdom cascades `<style>` declarations in `getComputedStyle` but runs no transitions. A CSS module's real rules can be checked by injecting the file with each `.name` replaced by the module's class (`addViewerStyles` in `GameBoxViewer.component.test.tsx`). Read the file through `node:path` and `import.meta.dirname`: jsdom's `URL` rejects `file:` URLs.
