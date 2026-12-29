---
title: Adding to the UI package
tags: primitives, icons, tiers
---

## Adding to the UI package

### Atomic tiers

Primitives are organised by atomic design, one folder per tier, exported under the same path (`@scope/ui/atoms/Spinner`):

- `src/atoms/`: one element or one behaviour that cannot be split further (a link, a spinner, an emoji).
- `src/molecules/`: a small group of atoms working as one unit (an icon slot, a button).
- `src/organisms/`: a section of a page built from molecules and atoms (the top navigation).

Templates and pages are not in the UI package. They are the app's layouts and routes.

Pick the lowest tier that holds the thing. A component that grows a second responsibility moves up a tier or splits. The app's own shell components follow the same tiers under `apps/web/components/<tier>/`.

### Where new primitives go

Add them to the matching tier in `packages/ui/src/`, never to `apps/web/components/` or a feature.

A primitive is anything feature-agnostic: a generic toast, a popover. If two features would otherwise share the same building block, lift it.

Where the other components go is in `.agents/skills/component-structure/SKILL.md`: feature components in `features/<feature>/src/components/`, app-only ones in `apps/web/components/`.

**Check Base UI before building or rebuilding an interactive primitive.** When a component needs focus management, dismissal, keyboard navigation or positioning, find its match in `@base-ui/react` first and wrap it before writing any of that behaviour by hand. It covers overlays (dialog, drawer, popover, tooltip, toast), menus (menu, context menu, navigation menu), pickers (select, combobox, autocomplete), form controls (checkbox, radio, switch, slider, number field, field, form, toggle) and disclosure (accordion, collapsible, tabs, scroll area). The `exports` of the installed package list the rest. Write the behaviour by hand only when nothing matches or the match cannot do what the design needs, and say which.

**Behaviour can come from Base UI. The look never does.** Wrap the matching `@base-ui/react/<part>` subpath in the UI package alone. Style every part with CSS Modules and the tokens, and animate it in CSS off Base UI's `data-starting-style`, `data-ending-style` and state attributes. A lint ban (`noRestrictedImports` on `@base-ui/**`, in the root Biome config) keeps the library out of every other package, so an app only ever renders the wrapped primitive and a screen never ships an unstyled part. Base UI renders a non-native trigger with `role="button"`, so never pass a link as a trigger's `render`.

**Layout options go on the primitive's props, not on consumer CSS.** When a preset such as a container's padding has to be overridden across many call sites, expose a prop rather than making consumers fight CSS specificity from their `className`.

**An input primitive owns its parsing.** A numeric text input accepts a comma as the decimal separator, caps decimals through a `maxDecimals` prop, and reports each accepted entry as a dot-decimal string through its own callback (`onAmountChange`), instead of every caller wiring a sanitiser into `onChange`. Keypads in many locales type `,`, and per-caller handlers drift until one screen accepts what another rejects. The parser accepts the partial forms typing passes through (`""`, `"."`, `"1."`) so entry is never interrupted, and drops an entry it cannot represent, leaving the value as it was. It is a pure function in the primitive's `.data.ts`, with its own tests.

Context-bearing libraries (`react`, `react-dom`, `@tanstack/react-query`, `next`) are `peerDependencies` of the UI package, never `dependencies`, so the app and the package share one copy of each context.

### Icons

Icons come from one icon library (`lucide-react` here), re-exported one by one from `packages/ui/src/Icon/Icon.ts`. Import them from `@scope/ui/Icon`, never from the library directly, and use the library's own suffixed names (`CheckIcon`, `XIcon`) with no wrappers. Adding an icon means adding its name to that export list, which keeps the set curated and the bundle cost visible. Lint enforces the import with `lint/plugins/vendor-lucide.grit`, lifted for `packages/ui/src/Icon`.

`IconProvider`, mounted through `UiProvider`, sets the defaults (16px, stroke 2). Pass `size` or `strokeWidth` on the icon to override them.

Set an icon's color in CSS, never through the `color` prop. Icons stroke with `currentColor`, so they take the parent's color by default; for a specific tone, give the icon a `className` from the call site's own module that sets `color: var(--ds-text-muted)` or another token. Lucide's `color` prop is a plain string, so `color="muted"` still compiles and draws a broken stroke. The `no-icon-color-prop` plugin bans `color` on any element whose name ends in `Icon`.

Icons are decorative (`aria-hidden`) by default. A standalone icon that conveys meaning takes `role="img"` and an `aria-label`. Inside a button, the accessible name goes on the button.

Lucide icons are client components that read React context, so Satori (`next/og`) cannot render them. A social image renders an icon with a `StaticIcon` component, passing the icon's raw data from the `lucide` package: `<StaticIcon icon={ChevronsRightStaticIcon} />`. The Icon module re-exports that data as `<Name>StaticIcon`; to use a new icon, add `export { Name as NameStaticIcon } from "lucide"` to `index.ts`. It strokes with `currentColor` like every other icon, so set `color` on a parent, which in an OG image is the parent's inline `style`. A lint block limits social-image and OG route files to `StaticIcon` and the `*StaticIcon` exports.

Custom artwork (the product logo, brand marks) is an `.svg` under `assets/`, imported as a component.

Never embed SVG markup directly in another component's JSX, and never reintroduce an app-local icon component in the app.

**An `.svg` file imports as a React component through SVGR**, configured once as a bundler rule in the app and as a plugin in every test config whose tests can reach the UI package, with the optimiser off in both so their output matches and the `viewBox` survives. Write `fill="currentColor"` into the file so CSS sets the colour. Type `*.svg` once for the whole repo, in a declaration file the base `tsconfig` lists. Never rely on the framework's generated declaration, which CI does not have.

### Social image cards

**A social card's real output is the PNG, not the browser render.** Satori (behind `next/og`) draws it in the fonts you load into it and supports a subset of CSS, so widths and gradients differ from the browser. To see one, render the component through `ImageResponse` from `next/og` and write the bytes to a file, or open the image route on the dev server.

**The jsdom tests do not prove a card draws.** Satori throws on a component that returns an array (`Cannot destructure property 'children'`), which React DOM renders without complaint. Return one element, or call a helper that returns the array.

Satori ignores class names, so a card is styled with inline `style`.
