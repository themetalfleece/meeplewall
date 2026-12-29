---
title: Load a module only when its feature activates
impact: CRITICAL
tags: bundle, lazy
---

## Conditional module loading

When a module only matters once a feature is switched on, import it at the point of activation rather than at module scope. A static import at the top of the file ships the module to every user, including the ones who never reach the feature.

**Incorrect.** Both implementations ship to everyone, whichever one the session ends up needing.

```ts
import { executeVariantA } from "./variantA";
import { executeVariantB } from "./variantB";
```

**Correct.** Each implementation is fetched only if its variant becomes active.

```ts
registerLoader("variantA", () => import("./variantA"));
registerLoader("variantB", () => import("./variantB"));
```

**The dynamic import must select only the implementation actually needed.** A loader that reaches for a shared barrel, or that imports both and picks one at runtime, has bought nothing: the bundler still has to include both.

The typical case is one implementation per provider or payment method: a session that only ever uses one must never load the others.
