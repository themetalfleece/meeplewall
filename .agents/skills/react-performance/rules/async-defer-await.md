---
title: Await in the branch that uses the value
impact: CRITICAL
tags: waterfalls, async
---

## Defer await until needed

An `await` at the top of a function blocks every branch below it, including the ones that never use the value. Move it past the guards, into the branch that actually needs it.

**Incorrect.** Every caller pays for the fetch, including the ones that return immediately.

```ts
const rates = await fetchTaxRates(regions);

if (!order) return null;

return computeTotals(order, rates);
```

**Correct.** The guard runs first, so the early return costs nothing.

```ts
if (!order) return null;

const rates = await fetchTaxRates(regions);

return computeTotals(order, rates);
```

## Do not start a promise you might not await

Starting the request early and awaiting it later is a **different** technique, and it only pays when there is real work between the two points for it to overlap with. Reordering past a guard is not work, so there is nothing to overlap and nothing to gain.

It also costs something. A promise you start and then abandon on an early return is a request nobody wanted, and its rejection is unhandled.

So start a promise early only when every path that starts it also awaits it, and there is genuine work in between. At that point you are writing `async-parallel`, and `Promise.all` says it more clearly.

## Check the cheap condition before the awaited one

When a branch needs both an awaited value and a cheap synchronous condition, test the cheap one first. Otherwise the call is paid for even when the branch can never run.

**Incorrect:**

```ts
const isEnabled = await getFlag("bulk-export");

if (isEnabled && selection.length > 0) startExport(selection);
```

**Correct:**

```ts
if (selection.length === 0) return;

const isEnabled = await getFlag("bulk-export");

if (isEnabled) startExport(selection);
```

Keep the original order when the synchronous condition is expensive, depends on the awaited value, or side effects must run in a fixed order.
