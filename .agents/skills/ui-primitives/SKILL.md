---
name: ui-primitives
description: >-
  The design-system package, animation, icons and the CSS rules of the project.
  Read before writing any JSX that renders a layout container, button, card,
  modal, tag or icon, before adding an animation or importing motion, before
  writing a .module.css file, and before adding anything to packages/ui.
  Explains where layout lives, why motion comes only from the barrel, and where
  a new primitive goes.
---

# UI primitives and styling

The design system is the UI package, `packages/ui` (`@scope/ui`). A single app without packages keeps it in one `components/ui/` directory under the same rules. It is built on four things: atomic tiers, design tokens as CSS custom properties with a `--ds-` prefix, CSS Modules, and a headless library (Base UI) for behaviour. A project that brands its tokens uses its own prefix everywhere this skill says `--ds-`.

## Rule files

Read it before adding to the UI package:

- `new-primitives` - where a new primitive, icon or social image card goes, and its tier

## The brand lives here, and only here

The UI package owns the product's whole visual identity: the tokens, the primitives and the layout components (`ui-design`, "One brand, owned by the UI package"). Apps and features hold no brand value: no colour, typeface, radius, shadow, outer width or page margin. When a screen needs something the package lacks, add it to the package as a variant, a token or a component, and use it from there.

**Layout components are primitives too.** The page frame (header, footer, content width, gutters), a narrow centred column for forms, a two-column detail layout that stacks on narrow screens, a surface, a tag and an inline status belong in the package's tiers, with catalogue entries, so every page is framed the same way.

**Rebranding** means editing the brand record, then the primitive tokens, then the semantic aliases, in that order, and looking at every screen in each colour scheme. No component changes. If a rebrand needs a component edit, a value was hardcoded or a role was missing a semantic token: fix that first.

## Use a primitive whenever one exists

Links, buttons, icons, inputs, cards, dialogs, menus: they all live in `packages/ui/`, in an atomic tier. Feature components compose these. Never reimplement a primitive in `apps/web` or a feature when the UI package already ships one.

**This applies inside `packages/ui` itself.** A molecule is built from atoms and an organism from molecules. When a lower tier can express the markup, use it over a bare `<button>`, `<a>` or `<input>`.

Lift a new primitive whenever a component repeats markup another can already produce.

Import from the tiered subpath: `import { Button } from "@scope/ui/molecules/Button"`. There is no bare `@scope/ui` entry, and the `exports` map keeps the surface explicit and tree-shakeable.

## Catalogue

Check here before writing markup a primitive might already produce. Each subpath is `@scope/ui/<tier>/<Name>`, and each component's TSDoc is its full contract. It changes with the package, and `validate` fails when the two disagree (`shared-libraries`, "Catalogue format").

This list is a template. Replace it with the project's real primitives, one bullet per subpath, saying what the primitive is for and any trap a caller must know.

- `atoms/LinkInternal`: an in-app link through the framework's link. With no `href` it renders a `<span>` that keeps the class, role and `data-*` and `aria-*` attributes.
- `atoms/LinkExternal`: an off-app link that opens a new tab with `rel="noopener noreferrer"`.
- `atoms/Spinner`: a `currentColor` ring sized by `--spinner-size`, with `role="status"` when it has a label.
- `atoms/Skeleton`: a placeholder that holds layout while content loads.
- `atoms/VisuallyHidden`: content for screen readers only.
- `molecules/Icon`: a square slot sized by the parent's `--icon-size`, rendering an icon descriptor: a library icon, an animated one, custom artwork, an image, a spinner or nothing.
- `molecules/Button`: every button. Size, shape, appearance and accent are data attributes. It renders a `<button>` or one of the link atoms by `purpose`, takes an icon descriptor on either side, and is icon-only and square when its children draw nothing.
- `molecules/TextInput`: a text input with leading and trailing slots.
- `molecules/Tooltip`: a sentence or two on hover and focus, wrapping the Base UI part.
- `organisms/Dialog`: a modal dialog, wrapping the Base UI part: focus trap, dismissal and stacking come from it.
- `organisms/Nav`: the top bar, with its routes, menus and action slot.
- `Motion`: `motion`, `AnimatePresence` and `MotionFeatures`. The only place to import animation from.
- `Icon`: the curated icons re-exported one by one, and `IconProvider`.
- `Theme/registry.css`: the design tokens and the global `.ds-*` classes, imported once in the app's root layout.
- `postcss.config`: the PostCSS config each app's own config re-exports, which expands the breakpoint custom media.
- `UiProvider`: every provider the design system needs (`MotionFeatures`, `IconProvider`), mounted once at an app's root.

Mount `UiProvider` above any provider that renders UI of its own, or that UI renders without the icon defaults and the motion features.

## Layout lives in CSS

A layout container is a native element (`<div>`, `<section>`, `<header>`...) with a class from the component's CSS module. `display`, `flex-direction`, `align-items`, `justify-content`, `flex-wrap` and `gap` go in that rule, never on component props. Name the class for what the element is (`.header`, `.actions`), not for its layout (`.rowCenter`).

Spacing uses the tokens: `gap: var(--ds-space-2)`, never a raw length.

Lint enforces this: the `no-layout-props` plugin (`lint/plugins/no-layout-props.md`) rejects `display`, `direction`, `justifyContent`, `alignItems`, `wrap` and `gap` on any capitalised JSX element.

**A primitive that accepts a consumer `className` writes its own layout under `:where()`.** At zero specificity the consumer's single class still wins. Without it the two tie and bundle order picks the winner.

**Wrapper primitives take hand-listed props.** A primitive with its own API declares its props explicitly and forwards a named `Pick` of native attributes instead of extending `ComponentPropsWithoutRef<E>`, so the API is discoverable. Widen the pick when a call site needs more.

**A primitive renders as what it is used for, through a prop.** A button that navigates renders the link atom by `purpose`. Never wrap one interactive primitive in another to borrow its look.

## Variants are data attributes

A prop that picks one look from a closed set (`size`, `tone`, `variant`, `shape`) is rendered raw as `data-<prop>`, with no prefix, and matched in the module's CSS. Never map it to a class in TypeScript (`SIZE_CLASS = { sm: styles.sizeSm }`).

```tsx
<span
  data-tone={tone}
  data-size={size}
  className={clsx(styles.tag, className)}
/>;
```

```css
:where(.tag:not([data-size]), .tag[data-size="sm"]) { … } /* default */
:where(.tag[data-size="md"]) { … }
```

- **The default lives in CSS.** Leave the prop undefined in TypeScript, so the attribute is absent, and give the default's rule both `:not([data-x])` and the explicit value. Each value's rule then stands alone, so a non-default never inherits a property only the default sets.
- **Keep variant rules under `:where()`.** An attribute selector adds specificity, and a consumer's single `className` must still win. Never `&[data-x]` without it.
- **Booleans stay classes**: `clsx(fullWidth && styles.fullWidth)`.
- **Prefer an ARIA attribute** when the state is semantic and already rendered (`aria-orientation`, `aria-current`, `aria-invalid`). A data attribute is for purely visual variants.
- **The attributes are internal.** Only the owning component's CSS (primitive or feature) selects on them. Never put one on another component's root, such as a feature's `data-variant` on a primitive: the primitive may use the same name. Set it on an element the feature renders itself.
- **A variant JavaScript also reads keeps one default, in JS.** When `variant` picks a renderer, it defaults in TypeScript, always renders the resolved value, and its CSS has no `:not([data-x])` branch. Two defaults would drift apart silently.
- **Sizes that only feed CSS stay in CSS.** Set them as custom properties in the variant's rule rather than a pixel map in TypeScript, and let child elements read them.
- **A size that follows its parent is a custom property the parent sets** (`--icon-size`, `--spinner-size`), read by the child. Not `em`.

## Typography lives in CSS

Text is a native element (`<h2>`, `<p>`, `<span>`) with a class from the component's module. Set the type style with one `font` shorthand token, then override single parts after it:

```css
.title {
  font: var(--ds-text-section);
  color: var(--ds-text-muted);
}
```

The `--ds-text-<role>` tokens are the type roles (such as `heading`, `section`, `content`, `label`, `badge`). Never set a raw `font-size` or `font-weight`: use the role, or the `--ds-font-size-*` and `--ds-font-weight-*` tokens under it. `font` resets `font-variant-numeric`, so numerals that must line up set `font-variant-numeric: lining-nums tabular-nums` after it.

**Font sizes are in `rem` and other lengths are in `px`.** The font-size tokens are `rem` and `body` is `1rem`, so text follows the size the user set in the browser. Spacing, radii and borders stay in `px`. The exceptions:

- `em` for letter-spacing and for an icon that ends a run of text, such as `NewTabMark`, which grows with it, and `ch` for a width counted in characters;
- `rem`, alone or added to `px`, for a height reserved for text and for the minimum of a grid track that holds text;
- `100%` and `fr` for fluid layout, `svh` and `dvh` for the viewport's height, and the safe-area insets;
- units that are not lengths (`ms`, `deg`).

**A box that holds text has a `min-height`, never a fixed height**, or larger text is clipped.

A project whose tokens are in `pt` divides each by 12: `12pt` is `16px` is `1rem`, `10.5pt` is `0.875rem`. Change the tokens and `body`, then every box with a fixed `px` height around text. At the browser's default size nothing should look different. A project with another convention states it in its root `AGENTS.md`.

The flat title card (`apps/web/src/components/TitleCard`, drawn by the game page's flat box, the collection views and the owner's expansion list) sizes its text, gap and padding in container units (`cqmin`) on purpose: they follow the card's shorter side, as the 3D card does, raised to the body and small text size where the card has room (with `fit="reader"`, as in the collection views and the expansion list), so a tube's narrow front stays legible, but capped in `cqmin` (`cardFontSizes`) so the longest word and the year each fit a line whole and the name fits three lines (a name that cannot fit three lines even at the 3D card's 8% floor is cut by the line clamp); the cap wins over the `rem` size, so at 200% text a word is never broken or cut. With `fit="front"`, the game stage's flat box, the card takes no `rem` floor: it scales as a picture would, as the 3D card does, so a box travelling from an entry lands looking as the stage's front does. A spine in the collection's spine view caps its turned name and context line the same way, at `min(<rem size>, <n>cqi)` of the spine's depth, so a thin box's name stays inside its spine; the spine's own width is `px` at 2 px a millimetre, its height follows by `aspect-ratio`, and the width is capped at `100cqi` of the list, less the gap after a spine, so a wide pouch keeps its shape on a phone.

The reset gives `h1` to `h6` `font: inherit` and every element `margin: 0`, so an unstyled heading reads as body text and only its class gives it a size.

## Reusable rules: `composes` from global

A pattern several modules repeat, and that is not a single `font` token, lives in `Theme/styles/` as a global `.ds-*` class, loaded once with the tokens. A module pulls it in by name, with no path:

```css
.label {
  composes: ds-truncate from global;
  font: var(--ds-text-content);
}
```

Typical classes: a container, rows and columns with their common alignments, truncate and line clamp, tabular numerals, a text gradient, dividers, and resets for a bare `<button>` or `<ul>`. The project's catalogue above lists its own. Check it before writing the same declarations in a module.

- `composes` works only in a rule whose selector is a single plain class: not a media query, not nesting.
- **A composed class and the module class have the same specificity, so load order picks the winner.** Never redeclare in the module a property the global class already sets.
- A `font` shorthand in the module resets every `font-variant-*`. A numerals class therefore sets `font-feature-settings`, which the shorthand leaves alone.
- A class used in one place is not a shared class. Keep the file short and each class named for the pattern.

## Animation

What animates, for how long and on which curve is in `.agents/skills/ui-emil/SKILL.md`. Read it before adding any motion. This section covers the engine and its imports. Most motion needs no engine: a CSS transition is the first choice, and `motion` is for springs, layout animation, gestures and the exit of an unmounting element.

**Import `motion` from `@scope/ui/Motion`, never from `motion/react`.** Both spell the call site `<motion.div>`, so only the import path says which you got. The UI package's is motion's feature-free `m` re-exported under the readable name, and it reads its features from context. The upstream one bakes the whole feature set into whatever chunk imports it, which for a first-screen component is the first-paint chunk.

`MotionFeatures`, mounted once through `UiProvider` at the app root, is the `LazyMotion` boundary that loads `domAnimation` after first paint and supplies every `motion` element below it.

**Nothing at runtime reports the wrong import**, so the lint ban is the whole guard: a `noRestrictedImports` pattern for the animation engine in the root Biome config. It covers every package that renders animations, the UI package included, since that is where new primitives are written. The exemption is the UI package's override, since the barrel lives there. Everything else goes through the barrel, tests included.

**Think before turning on `LazyMotion`'s `strict` flag.** It throws on any upstream `motion` below it and cannot tell the barrel's from a dependency's, so one dependency that renders its own `motion` element takes the route down.

**Never gate a wrapper that holds consumer `children` behind `Suspense` or a mount flag.** Swapping a static wrapper for its animated twin unmounts the subtree it holds the moment the engine lands: a field mid-edit loses its caret and its value, an open picker resets. The barrel's `motion` element renders the same with the features and without them, so their arrival re-renders the tree instead of replacing it. Animate the element that is already mounted.

**A component that holds nothing of the caller's may still load lazily.** The test is whether `children` cross the boundary, not whether the component animates. A leaf rendering only its own props, or a boundary whose fallback holds nothing (`Suspense fallback={null}` around an error row), tears down only what it owns, so the chunk split costs nothing.

**An animated icon is a glyph on the same barrel.** It is the static icon's own paths in a `motion.svg`, with variants for the moving parts, picked from one registry by key. Copy the paths from the icon library unchanged so the swap from the static icon cannot be seen. End every animation on a frame that looks like the first, because a hover that ends resets the icon at once. Before the motion features arrive it renders as the plain icon, and it holds still under reduced motion. Do not add an animated-icon library for this: such a package typically cannot be tree-shaken and imports the upstream engine with every feature.

**A new animation adds no new engine.** When CSS cannot express it, declare it with `motion.*` plus `AnimatePresence` from the same barrel and it rides the bundle already being loaded. A hook or component the barrel lacks is added to the barrel. Reach for a feature outside `domAnimation` (drag, layout animation) only by widening the one feature bundle in `packages/ui/src/Motion/`, so the cost stays visible in one place.

## CSS rules

- CSS Modules exclusively (`.module.css`) with native CSS nesting.
- No utility libraries. No Tailwind.
- No preprocessors. PostCSS runs only to expand custom media, from one config in the UI package that each app re-exports. Everything else is plain CSS.
- **Breakpoints are custom media**, `@media (--ds-breakpoint-min-md)`, generated from one `BREAKPOINTS` constant in `Theme/sizes/`. `max` is a strict `<`, so exactly one of `min` and `max` matches at any width. Never write a raw width in a query.
- Global element styles go in the app's `app/globals.css`. Design tokens go in the UI package's `Theme/`.
- **Never hardcode a colour.** Every colour is a token. Add one to `Theme/colors/` when you need it.
- **Pick the edge by what it does.** A line that separates regions is a `border`, counted in the height under the global `border-box`. A line that outlines a control is a `box-shadow` ring, so it takes no layout space and a state change never shifts the control. `outline` is for focus only. When a 1px border would leave centred content on a half pixel, use an inset `box-shadow` for the separator too.
- **Never mix a full radius with a small radius on one box.** When adjacent radii overflow a side, CSS scales every corner down by the same factor, so `9999px 6px 6px 9999px` renders the small corners square. A half-pill takes half its height for the round side.
- **Add `:where()` and global classes deliberately.** Both change who wins. `:where()` drops a rule to zero specificity, so any single consumer class overrides it, which is right for a primitive whose layout or variant rules a caller may adjust. A global class applies wherever its name appears and ties with a module class, so load order decides between them.
- **Transitions name each property**, never `all`: colours and shadows on the fast duration token, a press `transform` on the press token. Every duration and curve is a motion token, never a literal. `ui-emil` has the value for each interaction.
- **A pressable control drawn by hand takes `Button`'s press** with `composes: ds-pressable from global` (the theme's `global.css`): the scale, the room it gives up at the edge, and none of it under reduced motion. Use `Button` itself where its size fits.
- **Look for a prefixed property in the built CSS.** The build drops a `-webkit-` line that stands beside its plain form when its own browser targets do not need it, and those leave out iOS Safari. Write the prefixed line alone where only iOS reads it, as `-webkit-text-size-adjust` is.
- **Hover styles live under `@media (hover: hover)`**, and hover movement under `@media (hover: hover) and (pointer: fine)` (`ui-emil`). A disabled control changes its colours, never its opacity.
- Focus is `outline: 2px solid var(--ds-focus-ring)` with a 2px offset.

## Design tokens

Every style value comes from the tokens in `packages/ui/src/Theme/`, loaded once in the app's root layout through `Theme/registry.css`.

**Reach for a semantic token first** (`--ds-text-muted`, `--ds-button-md-height`). Fall back to a primitive (`--ds-neutral-500`, `--ds-space-4`) only when no semantic token fits, and add the missing semantic token when the value will repeat. When no token covers a value at all, add one to the matching file. Never write the literal.

Colours, in `Theme/colors/`:

- `primitive.css` holds the raw palette, mirroring the design file's colour collection.
- `semantic.css` holds only aliases of primitives (`--ds-success` is `--ds-green`), plus shadows built from them.
- Names are `--ds-<hue>[-<step>][-<alpha>]`. Only ramps have a step (`neutral-000` to `neutral-900`). `<alpha>` is the opacity in percent, zero-padded (`008`, `060`), and is left out at 100.
- **An alpha token is opaque**: `color-mix(in srgb, <base> N%, <page colour>)`, which equals that opacity composited over the page, so it follows its base. Mix in `srgb`, not `oklch`: browsers composite transparency in sRGB, and an `oklch` mix drifts from the design file's alpha variants. A shadow layer is the one place a colour mixes to `transparent`.
- **A rounded box that scrolls and holds a canvas gets a transparent border.** On a GPU, Chromium paints its solid background on the scrolled layer and draws that layer as an opaque rectangle, so its corners show black. A border keeps the background on the box. Software rendering, so CI and a default headless run, never shows it: look with `--use-angle=gl --enable-gpu --ignore-gpu-blocklist`.
- **Base values round-trip to the design file exactly.** Change the design file first, then the value here. Never tune one by eye.

Sizes, in `Theme/sizes/`:

- `primitive.css` holds the spacing, radius, font size, font weight and container scales, and the layout grid.
- `semantic.css` holds component sizes (`--ds-button-md-height`, `--ds-card-radius-inner`) that alias the scales. A literal is allowed only where the design sits off the scale.
- Size steps use the standard names (`sm`, `md`, `lg`), never single letters.
- The type roles (`--ds-text-<role>`) live here as `font` shorthands. The same prefix holds the text colours in `colors/semantic.css` (`--ds-text-muted`), so check both files before adding a name.

Global styles, in `Theme/styles/`: the font family, the motion tokens (`--ds-duration-*`, `--ds-ease*`) and the global `.ds-*` classes. `ui-emil` says which duration bands and curves the tokens hold, and how a tempo token scales them.

**The design file is read-only.** Never change it, its variables or its names unless told to. When a code change implies a design-file change, say what the file would need.
