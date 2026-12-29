---
name: component-structure
description: >-
  Where a file goes in the project and what belongs in it. Read before creating
  a component directory, adding a file to one, extracting a helper out of a
  component, or moving a hook, type, or standalone function. Covers the
  ComponentName.* file convention, inner components, per-variant subdirectories,
  and the rules for what may never live in a .component.tsx. Also before adding
  a workspace dependency or an import across packages, features and apps: the
  layering rule says which way imports may point.
---

# Component structure and file placement

## Which layer

The code has three layers, lowest first: shared packages, features, apps. Each may import from a layer below it. A package imports only other packages, a feature never imports another feature, and nothing imports an app.

| Layer    | pnpm monorepo | Single-app repo              |
| -------- | ------------- | ---------------------------- |
| Packages | `packages/*`  | `lib/`, shared `components/` |
| Features | `features/*`  | `features/<feature>/`        |
| Apps     | `apps/*`      | `app/` (routes and shell)    |

In a single-app repo the layers are directories, not workspace packages, and the rule is the same: `lib/` imports nothing from `features/` or `app/`, one feature directory never imports another, and nothing imports from `app/`. Where this skill says `packages/ui`, read the shared component directory; where it says `@scope/<package>`, read the `@/` alias.

When a package needs something a feature or app owns, such as a route parser, an app name or a page path, the caller passes it in as a prop, an argument or a config value. A shared `SupportChat` component is the shape: it takes `appName` and `resolveOrderId` as props, and the app hands it the app name from its own config and the order-page pathname parser from the orders feature. A package that names one app's identity or one feature's URLs is a feature in the wrong directory.

Unless the project has a lint rule for it, check this in review: a package's `package.json` lists no feature or app, and nothing outside `apps/` imports the app's `@/` alias.

## The component directory

Each component lives in its own directory. Create only the files it needs.

```
ComponentName/
  ComponentName.component.tsx   # React component
  ComponentName.module.css      # Scoped CSS module styles
  ComponentName.types.ts        # Types and interfaces (props, data shapes)
  ComponentName.constants.ts    # Constants and static data
  ComponentName.hooks.ts        # Custom hooks
  ComponentName.data.ts         # API calls, data-fetching, computation
  ComponentName.tracking.ts     # Analytics hooks and their types
```

**No `index.ts`.** Import the file itself: `@/components/SiteFooter/SiteFooter.component`. A package gives a component its short path in its `exports` map (`@scope/ui/molecules/Button`), not with a re-export file. `noBarrelFile` fails on one.

## What must leave `.component.tsx`

Keep it focused on rendering. Each of these has a required destination:

- **Types and interfaces** go in `.types.ts`. Never define a props type inline. The exception is analytics types (event names, tracking context, tracking hook return shapes), which live in `.tracking.ts` beside the hooks that use them.
- **`useEffect` hooks** go in `.hooks.ts`. Click-outside handlers, data-fetching side effects, ref syncing: all of them, never inline.
- **Standalone functions** go in `.hooks.ts` (behaviour) or `.data.ts` (computation and data fetching). Encoding helpers, validators, formatters.
- **Large computation or data fetching** goes in `.data.ts`. Price conversion, totals, tax calculation. Never `.spec.ts`, which is reserved for tests.
- **SVG icons** go in `packages/ui/src/Icon/` as their own component, exported from `@scope/ui/Icon`. The rules are in `ui-primitives`, its `new-primitives` rule.

## Inner components

Use an inner component for a repeated or distinct UI fragment inside a feature directory. `ProductPicker/ProductRow.component.tsx` renders one thumbnail plus name plus price tag inside the picker's modal list.

Inner components drop the parent's prefix, because the directory already conveys scope: the file is `ProductRow.component.tsx` and the export is `ProductRow`. Re-add the prefix only when the bare name would be too generic to read at a glance.

They live beside their parent, never in a separate top-level directory. An inner component that needs more than its one `.component.tsx` (styles, types, hooks) gets its own folder inside the parent's: `organisms/Nav/Routes/`. Its files carry only its own name, `Routes.component.tsx` and never `NavRoutes.component.tsx`, since the path already says where it sits. A directory never grows a long flat list of several components' files.

**Nesting stops at one level.** An inner component never has inner components of its own, in a file or a folder. When it needs one, that piece becomes a sibling in the parent's folder (`organisms/Nav/Route/` beside `organisms/Nav/Routes/`). Once it is used outside the parent, it becomes a component in its own tier. A component that seems to need a third level is doing too much: split it.

## Folders by concern

**Every module in `lib/` lives in a folder named for its concern**, never loose. The same goes for a package's `src/` once it holds more than five modules of its own: then all of them are sorted, and only an entry file or a types file every folder uses stays at the top. A flat list of sixty files hides which ones belong together, and a reader opens ten to find the one.

- **Name the folder for what the code is about** (`collection/`, `navigation/`, `transport/`), never for what kind of code it is (`utils/`, `helpers/`, `hooks/`, `common/`). When no folder fits, the module is a new concern: give it one, even for a single file.
- **Pick the folder of the module's main reader.** A type or constant sits with the code that decides it, not with each that reads it.
- **A test sits beside its module**, and a fake or fixture in `testing/`.
- **Imports between folders** follow `.agents/skills/typescript-style/rules/import-boundaries.md`.
- **A package's public subpath does not follow the folder.** `exports` maps `./request-sync` to wherever the file is, so a move inside a package changes no importer.
- **A folder past about fifteen modules holds two concerns.** Split it.

Unless the project has a lint check for it, check this in review.

## Classes and their helpers

**One domain class per implementation file.** Name the file for the class. Expose related construction, codec and query-building behaviour as class statics rather than as adjacent `build*` / `encode*` / `decode*` functions.

**A file-private helper beside a class belongs on the class.** Every free function in that file that only serves the class moves onto it: a `static` when it needs no instance state (`Invoice.resolveCurrency`, `OrderSummary.describeLineItem`), a `#private` method or getter when it reads any (`#describeLine`, `#readPaidAt`). This covers `read*` / `resolve*` / `describe*` / `is*`, not just the `build*` family. A genuinely reusable helper goes to the shared package instead. Never leave it as a loose sibling.

See `.agents/skills/data-modeling/SKILL.md` for when a class is the right shape.

## Per-variant files

When a feature has a group of per-variant implementations of the same concern, one per provider or per platform (`stripe.payment.ts` + `paypal.payment.ts`, `stripe.refund.ts` + `paypal.refund.ts`), move the group into a subdirectory named for the concern: `payment/`, `refund/`.

The dispatcher that picks a variant and the shared types for that concern belong **inside** that subdirectory alongside the per-variant implementations. A reader then finds the whole concern in one place, and adding a variant touches one directory.

```
lib/checkout/
  payment/
    payment.ts            # dispatcher
    payment.types.ts      # shared types
    stripe.payment.ts
    paypal.payment.ts
  CheckoutTotals.ts       # not variant-specific, stays at the root
```

Siblings that are not variant-specific (`CheckoutTotals`, `useCheckoutTotals`) stay at the parent `lib/<domain>/` root.

A larger concern scales the same way: each variant's payload types, schemas, data helpers, execution and tests live in separate `stripe.payment.*` / `paypal.payment.*` files. The dispatcher holds only routing and orchestration, and loads each variant's executor with a dynamic `import()` so a user who never picks a variant never downloads its code.

## Feature and package boundaries

- Feature-scoped utilities live under `features/<feature>/src/lib/` and may only be consumed by route entry files, the app's server wrappers and that feature's own internals. The package's `exports` map enforces the outer edge: a module it does not list cannot be imported from outside. Who imports a listed one is checked in review.
- **Each component lives with its narrowest owner.** Pick the first that fits:
  - A **primitive**, feature-agnostic and reusable (a button, a tooltip, a date display): `packages/ui/src/<tier>/<PrimitiveName>/`, where the tier is `atoms`, `molecules` or `organisms`. See `.agents/skills/ui-primitives/SKILL.md`.
  - A **feature component**, owned by one feature (CheckoutForm, OrderDetail, OrderList): `features/<feature>/src/components/`.
  - An **app-only component**, used by the app shell and by nothing else (Footer, HomeLink, JsonLd, LegalConsent), or a server wrapper that feeds a feature its initial data (ServerCheckoutForm, ServerOrderDetail): `apps/web/components/`. A new one goes in its atomic tier, `apps/web/components/<tier>/`.
- **`apps/web/components/` is not a staging area.** Once a second app or package needs one of its components, move it to the package it belongs in rather than importing across.
