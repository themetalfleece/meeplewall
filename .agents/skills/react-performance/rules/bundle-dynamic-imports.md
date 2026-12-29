---
title: Lazy-load heavy components
impact: CRITICAL
tags: bundle, lazy
---

## Dynamic imports for heavy components

A component the first screen does not render should not be in the first-load bundle.

**Incorrect:**

```tsx
import { OrderDetailModal } from "./OrderDetailModal.component";
```

**Correct:**

```tsx
const OrderDetailModal = lazy(() =>
  import("./OrderDetailModal.component").then((module) => ({
    default: module.OrderDetailModal,
  }))
);
```

`lazy` reads the module's `default` export, so a named export needs that `then`.

## Keep the dependency out of every path that reaches it

Making one component lazy achieves nothing if a static import elsewhere pulls the same dependency into the initial chunk. Once something is lazy, every route into it has to stay lazy: the module that mounts it, and any barrel a first-load consumer imports.

That is the failure mode to watch for in review. A lazy component plus one static import of the same library is the same bundle as before, with more indirection.

Heavy third-party SDKs are the case that matters. The provider that mounts them imports no SDK itself and mounts each one through `React.lazy`, as a sibling of the app rather than an ancestor, so adding one never remounts the app. Neither may any barrel a cross-route consumer imports reach an SDK.

The client-JS budget is what catches a regression here. A budget failure is the regression, not the budget.

## Keep every dynamic path literal

A bundler includes what it can prove is reachable. A path held in a variable hides the target, so the bundler either includes every file that could match or cannot analyse the import at all.

**Incorrect:**

```ts
const PANEL_PATHS = { billing: "./panels/billing", team: "./panels/team" };

const panel = await import(PANEL_PATHS[name]);
```

**Correct.** A map of thunks, each with a literal path.

```ts
const PANEL_LOADERS = {
  billing: () => import("./panels/billing"),
  team: () => import("./panels/team"),
};

const panel = await PANEL_LOADERS[name]();
```

The same holds for file-system paths in server code. Next.js traces which files a route needs from its `import`, `require` and `fs` calls, and a path joined from a variable widens the trace to everything it might be. Write each final path as a literal at the call site.
