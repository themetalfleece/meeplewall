---
title: Import boundaries
tags: imports, structure
---

## No parent-relative imports two or more levels up

Never import from `../../` or deeper. A deep relative path breaks the moment a file moves.

| Reaching                                    | Use                                                  |
| ------------------------------------------- | ---------------------------------------------------- |
| A sibling file                              | `./foo`                                              |
| Another folder one level up, in a package   | `../folder/foo`                                      |
| Another directory of an app                 | `@/components/...`, `@/features/...`, `@/config/...` |
| Another workspace package                   | `@scope/<package>/<subpath>`                         |
| A folder two or more levels away, a package | `@scope/<this package>/<subpath>`, if it is exported |

This holds for a per-variant group (`payment/`, `refund/`) as for any other folder: siblings by `./stripe.payment`, the folder beside it by `../refund/refund.types`. When a package file needs something further away that is not exported, the two belong closer together. Move one rather than adding an internal helper to the public `exports`.

The package scope comes from the project's root `AGENTS.md`. A single-app repo has only the `@/` alias and the two relative forms.

Biome's `noRestrictedImports` enforces the ban on two levels.

**Incorrect:**

```ts
import { formatTax } from "../../lib/tax/formatTax";
```

**Correct**, in `apps/web`:

```ts
import { formatTax } from "@/lib/tax/formatTax";
```

**Correct**, in a package, from `src/lib/checkout/total.ts`:

```ts
import { formatTax } from "../tax/formatTax";
```

## Feature and SDK boundaries

Who may import a feature's `src/lib/` is in `.agents/skills/component-structure/SKILL.md`.

A heavy third-party SDK may only be imported inside the one package that wraps it. See `.agents/skills/package-management/SKILL.md`.
