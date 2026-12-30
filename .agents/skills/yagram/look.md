# The page's look

A part of the yagram skill, installed with [SKILL.md](SKILL.md) and overwritten with it.

**The page looks like the project it maps, and holds no look of its own.** Nobody tells you where that look is: find it first, then write it into the map.

## Finding it

Every project keeps its look somewhere else, so look in this order and stop at the first that holds real, used styles:

1. **What the repository says**: the agents' instructions, the README and any design or brand document. They often name the design system and its rules.
2. **A package or folder of shared components**, whatever it is called: `ui`, `design-system`, `components`, `kit`, `theme`. Follow the imports of a few real screens to where their button, field and card come from. It can also be a dependency, a component library with the project's theme on it.
3. **The tokens**: custom properties on `:root`, a Tailwind `@theme` or config, a theme object in TypeScript, Sass or Less variables, a tokens file in JSON.
4. **The styles that prevail**, when nothing is shared: open the main screens' styles, and count which colours, fonts, sizes, corners and spacing come back most. Take the ones of the product itself, not of an old page, a story, a mail or a test.
5. **The running product**, when the code does not settle it: open it, and read the computed styles of its page, a heading, its main button, a field and a card, in light and in dark.

Take the names from what is used, since a design system can hold tokens no screen has. When two looks compete, such as a site and an admin, use the one of the main product, and ask the user when that is unclear. Leave the package's look only when the repository has no interface at all, and say so.

Then write down where you found it, in a comment at the top of `theme.css`, for whoever changes it next.

## Using it

- **Its components come first.** `components` in the config names a module that exports `components`, with the design system's own `Button`, `TextInput`, `TextArea` and `Surface`. A `Surface` brings its own padding, and a background, since it can lie over the drawing. Leave out what the design system has not, and type the rest as `Partial<MapComponents>`, from `yagram`. Each takes the props that names and **passes them all to its element**: the page gives its buttons an `aria-pressed` or `aria-disabled` for their state, an `href` where one is a link, and a `className` for their shape and colours in a list. **It must also draw those states**, which many buttons don't: `[aria-pressed="true"]` and `[aria-current="true"]` mark the step, the view or the choice that shows, and `[aria-disabled="true"]` is a button with nothing to do now. Without them nobody sees which step the drawing is on. Add the few lines of CSS to the wrapper, in the design's own colours. It draws `appearance` too: `secondary` is for every button but the one to press next, so a wrapper that drops it makes them all shout. `TextInput` and `TextArea` show the `label` they are given and pass the rest to the field itself. The question bar hides that label and shows the placeholder, so a field whose label stands in the placeholder's place, as Material's does, has to show both. A thin wrapper fits a component that names its props otherwise. One that can't be a link, or whose inline styles win over a class, doesn't fit: leave the package's own in its place, and match it with the tokens. The page is React, so with components of another framework, or none, skip this and match them with the tokens.
- **Its tokens come next.** `theme` names a stylesheet that loads the design system's and sets the `--map-` tokens from it. Load only what holds tokens and fonts: rules for `body`, `button` or `input` would restyle the map's page too, and break it. Where one file has both, copy the values instead. Name a design token there wherever the project has one. Write a raw value only when the project does, or when its tokens cannot be loaded as CSS, and say in a comment where it comes from. The package's `src/page/theme.css` lists them all, each with a default for light and dark.
- **With Tailwind 4, let the page's build run it.** Add `@tailwindcss/vite`, at the version of the project's Tailwind, beside yagram, and `plugins: [tailwindcss()]` to the config, then start `yagram dev` again if it runs. `theme.css` imports the project's own stylesheet, the one with `@import "tailwindcss"` and `@theme`, and names with `@source` each folder and file that holds classes: the components', and `./components.tsx`. Tailwind's own reset does the page no harm, being in a layer. Without the plugin the classes mean nothing here: the buttons lose their shape, and `check` can't see it. For Tailwind 3, or another tool with no Vite plugin, copy the values into `theme.css` and leave the package's own components in place.
- **Its fonts load from the page's own files**, imported by that stylesheet as the project does, never from another site.
- **Every colour is set for light and for dark** when the project has both. The page follows the reader's system, `prefers-color-scheme`, so colours the project keeps under a class or an attribute, such as `[data-theme="dark"]`, are written again under that. When it has one scheme, set `color-scheme` to it, and the page keeps to that one.
- **Shown code has colours of its own**, `--map-code-keyword`, `-string`, `-value` and `-name`, each to read on `--map-page`. Use the design's own code theme when it has one, or its few inks: two may share one.
- `--map-uses` and `--map-used-by` must differ at a glance, each with an ink that reads on it: `--map-on-uses` and `--map-on-used-by`.
- **Compare it with the product**: put the map beside one of its main screens. The font, the page's colour, the buttons, the fields and the cards should look like one product, and all text must still read well on what is behind it.
- The drawings' own parts are in the package, drawn with those tokens. Restyle the tokens, not the class names, which change without notice.
