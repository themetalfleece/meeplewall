---
name: performance
description: >-
  Read before adding a public route, a hero image, a font, a third-party
  script, a large dependency or a client component high in the tree, and
  before stating any speed result. Covers the Core Web Vitals targets,
  per-route budgets, the order of evidence a claim needs, the per-route
  checklist, and diagnosis by metric. A reported slowdown starts in
  `debugging`. Code-level rendering rules are `react-performance`.
upstream: addyosmani/web-quality-skills
---

# Performance

`.agents/skills/react-performance/SKILL.md` holds the code rules: memoisation, effects, bundle imports. This skill is the layer above. It says what outcome a route must reach and how to know whether it does.

The measurement discipline and the starter budgets are adapted from Addy Osmani's web-quality skills (see `.agents/skill-lock.json`).

**Never state a performance result without a measurement.** "This should be faster" is a hypothesis. Label it as one.

## Targets

The Core Web Vitals, at the 75th percentile of real visits, mobile and desktop judged separately:

| Metric                    | Measures                                       | Good           |
| ------------------------- | ---------------------------------------------- | -------------- |
| Largest Contentful Paint  | when the main content appears                  | 2.5 s or less  |
| Interaction to Next Paint | how long an interaction takes to show a result | 200 ms or less |
| Cumulative Layout Shift   | how much the layout moves unexpectedly         | 0.1 or less    |

Time to first byte under 800 ms is a diagnostic for the first of these, not a goal of its own. Check web.dev for the current metrics and thresholds before quoting them in a report: the browser vendor sets them, and the set of metrics has changed before.

**Budgets are the project's, recorded in its specs.** Which routes they apply to and what the numbers are is asked at kickoff. Until the user sets them, use these as first guardrails for a public route, and say they are defaults taken from the upstream skill in 2026:

| Resource                            | Starting budget |
| ----------------------------------- | --------------- |
| Compressed JavaScript on first load | under 300 KB    |
| CSS                                 | under 100 KB    |
| Images above the fold               | under 500 KB    |
| Fonts                               | under 100 KB    |
| Third-party scripts                 | under 200 KB    |
| Total page weight                   | under 1.5 MB    |

A signed-in product screen used all day has different priorities from a landing page: interaction speed and navigation between screens matter more than first load. The spec says which routes are which.

## Evidence, strongest first

1. **Field data**: real visits, from the project's own monitoring or the public Chrome dataset for the origin. Missing field data means unknown. It never means passing.
2. **A trace** of the route in a browser, under mobile conditions: a slowed CPU and a throttled network. Run at least three equivalent loads and report the median and the range.
3. **The build's bundle analysis**, for what is shipped. It shows bytes, not how the page behaves.
4. **Reading the code.** A hypothesis until one of the above confirms it.

Record the conditions with every number: device emulation, throttling, cold or warm cache, signed in or out. A number without conditions cannot be compared with the next one.

Measure before the change and after it, the same way. One change at a time, or the result cannot be attributed.

If the session has a browser-debugging skill for a metric, or the framework ships an optimiser skill for bundles or caching, follow its procedure for the diagnosis.

## What a changed route owes

For a public route the change adds or alters, check each and record the result:

- **The largest element is identified.** It is in the server-rendered HTML, it is not lazy-loaded, it is fetched at high priority, and it has dimensions. Use the image component's current API for priority: read the installed docs, since the prop has been renamed across versions (`.agents/skills/nextjs/SKILL.md`).
- **Nothing shifts.** Images and embeds have reserved space. Fonts load through the framework's font system so text does not reflow. Nothing is injected above existing content after load. A placeholder that collapses when its content arrives shifts the page as much as a missing one.
- **One key interaction is traced** under a slowed CPU, and its time to the next paint is within target.
- **Each third-party script is justified**, loaded with the least blocking strategy that works, and counted against the budget.
- **The route is static or cached unless the spec says it must be dynamic.** A change that makes a static route dynamic is a decision, not a side effect.
- **First-load JavaScript is compared with the budget**, and the increase from this change is stated.

For a product screen behind sign-in: trace the main interaction and the navigation into the screen, and count the queries and the server time for the route, against a budget the spec sets. Skip the crawl-facing items.

## Diagnosing by metric

**Largest Contentful Paint** splits into four parts: time to first byte, the delay before the resource starts loading, the time it takes to load, and the delay before it renders. Find which part is large before changing anything. A slow first byte is a server or caching problem, and no image optimisation fixes it. A long load delay means the browser found the resource late: it was in CSS, lazy, or injected by script.

**Interaction to Next Paint** splits into three: the delay before the handler runs, the handler's own time, and the time to paint the result. A long input delay means something else was holding the main thread. A long handler is work to split, defer or move off the interaction. Memoisation helps only where it removes measured repeated work (`react-performance`).

**Cumulative Layout Shift.** Find the element that moved first, then what moved it. The element that shifted is often the victim of something inserted above it.

## Long lists

Learned on a collection of 2,000 games, at 4x CPU slowdown:

- **A list of thousands is a block, never a flex or grid container, where its layout allows.** A flex container measures every item again each time one changes size: 58 ms a layout against 6 for `display: flow-root` with margins, and 275 ms against 9 for wrapping spines laid out as `inline-flex` words of a line. `content-visibility: auto` on the items does not help with that.
- **`overflow: hidden` on the root behind a dialog lays the whole page out** as the dialog starts to slide. `useStillPage` (`apps/web/src/lib/display/still-page.ts`) holds the page by the touch instead.
- **On Android, focusing a field looks at up to 50 focusable elements after it**, for the keyboard's next key, and each one skipped by `content-visibility` is styled there and then: 126 ms for 50 games at 5x CPU slowdown, on the first tap only. The search stops at a submit button, so one stands right after the search field (`Rail`). Desktop Chromium does not do this, so no trace here shows it.
- **Reading a rect after writing a style forces that layout.** Count them in a trace (`Layout` events with few dirty objects and a long duration) before touching script.
- **Build whole only what is near the window** (`useNearRange`), keep each item's element and size when it is not, and hand an unchanged item the same props (`CollectionSelection`). Start the range over when the layout changes: one measured in a dense view builds hundreds in a sparse one.
- **What is left of a sort is the reorder itself**: of about 300 ms, a third is React comparing the items and half is the browser moving, styling and laying out 2,000 list items. Opening a modal dialog costs about 85 ms of style and layout, since everything behind it turns inert. Only fewer items in the page would lower either.

## Real-user monitoring

Lab traces cannot show what real devices and networks do. A project that cares about these numbers reports the vitals from real visits, grouped by route pattern and release, and reads the 75th percentile, never the average.

Adding that telemetry is the user's decision: it is a vendor, a cost and a privacy question (`.agents/skills/privacy/SKILL.md`). Ask at kickoff.

## In CI

A budget a machine checks holds. A budget in prose does not. Where the project has a bundle-size check or a lab audit in CI, assert on the metric values and the bytes, never on a composite score.

## Reporting

A performance claim in the final report is a row: the metric, the route, the conditions, before, after, and the source of the numbers. Field results for a change are "pending" until real visits arrive after the release. Say so.

## What needs asking

At kickoff: the budgets, which routes are performance-critical, the slowest device and network the product must serve, and whether real-user monitoring is wanted. At intake: any change that would exceed a budget, make a static route dynamic, or add a third-party script.
