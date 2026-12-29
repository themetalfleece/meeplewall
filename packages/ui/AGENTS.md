# packages/ui

`@meeplewall/ui`: the design system: the first primitives in `src/atoms/` and `src/molecules/` (the `shared-libraries` catalogue lists them), and the theme in `src/Theme/`: the C1 Meeple Soft tokens under their `--ds-` names, light and dark, the Comfortaa and Ubuntu fonts, and Meeplewall's own tokens (a colour per shelf, the 3D box's scene).

Read `.agents/skills/ui-primitives/SKILL.md` before adding to it.

## Rules

- **The brand's tokens and Meeplewall's own are kept apart.** The tokens for a colour per shelf, the 3D box's scene, the rail and the slider sit in a commented block at the end of each scheme in `colors/semantic.css` and at the end of `sizes/semantic.css`. Comfortaa's Greek 700 is the only Greek face: only the title card's family (`--ds-font-title-card`) names it, so only a card with a Greek name loads it.
- **A semantic colour token is set in all three scheme blocks** of `colors/semantic.css`: light, dark by the system, and dark by `data-theme`. `Theme.test.ts` fails when the blocks differ in their roles or the two dark ones in their values, and when a pair the app draws falls under WCAG AA.
- **Font sizes are in `rem`, every other length in `px`.**
- **The package exports source, with no build step.** `registry.css` is CSS, and `next/font/local` in `fonts.ts` must run through Next's compiler, so `apps/web` lists the package in `transpilePackages`. The font paths in `fonts.ts` are relative to that file and reach this package's own `node_modules`.
- **The social images draw in the brand faces too.** `fonts/socialImageFonts.ts` reads Fontsource's WOFF files, since `next/og` reads no WOFF2, through `new URL(..., import.meta.url)` so the build copies them into the standalone output. Each family lists its Latin Extended face after its Latin one, and the renderer takes a letter missing from the first from the next.
- **The system map (`docs/system-map`) uses the components and `registry.css` too, built by Vite.** So a component never imports `next`; only `Theme/fonts` does.
- `next` and `react` are `peerDependencies`; the copies under `devDependencies` are for the typecheck.
- **A primitive compiles here too**, with `jsx: react-jsx` and the DOM lib; `src/css-modules.d.ts` types its CSS module for this package's own typecheck. Its tests run in jsdom and read the markup `react-dom/server` renders; behaviour a caller wires is proved in the caller's tests.
- **The 3D box reads `--ds-box-scene` at run time.** `apps/web`'s `GameBoxViewer` passes its computed value to the renderer, which takes only a colour string, and remounts the box when the scheme changes.
