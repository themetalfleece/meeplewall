# Brand: C1 Meeple Soft, with shelf colours

Meeplewall wears the C1 Meeple Soft system, plus one colour per shelf. The values live in the tokens of `packages/ui/src/Theme/`; this file says what they are and why. A rebrand edits this file, then the primitive tokens, then the semantic ones (`ui-primitives`, "Rebranding").

## Style

**Emil's style (`ui-emil`)**, with C1 as the look:

- **emil decides interaction and motion**: how the split, the sheet, the travelling box, the scrubbers and presses behave and feel.
- **C1 decides the look**: palette, type, shape, shadow, and the motion tokens' values. Where emil's defaults and C1's tokens differ, the tokens win: C1's short durations (`--ds-duration-press` 80ms, `--ds-duration-fast` 120ms on `--ds-ease`) and no overshoot. The longer durations of the split and the sheet are tokens too, in the bands `ui-emil` gives. The same holds for the rest: C1's pill and 24px shape over emil's, the coral shadow in light and no shadow in dark over emil's soft shadow in both, Comfortaa and Ubuntu over emil's system font, and an opaque header over a translucent one.

## Values

C1's values live in `packages/ui/src/Theme/`. The named colours:

| Role                   | Light                                  | Dark                                   |
| ---------------------- | -------------------------------------- | -------------------------------------- |
| Ground                 | warm white `#fffdf8`                   | plum `#19161f`                         |
| Header, raised surface | blush `#fff1ec`                        | `#241c22`                              |
| Surface                | `#ffffff`                              | `#211d29`                              |
| Text                   | ink `#2a2633`                          | `#f5f0f7`                              |
| Muted text             | `#6d6778`                              | `#b8afc2`                              |
| Placeholder            | `#938d9d`                              | `#766e81`                              |
| Lines                  | `#f0e9e4`, strong `#ddd2cb`            | `#322b38`, strong `#4a4152`            |
| Accent                 | coral, `#c4473d` as the token          | coral `#ff7d71`                        |
| Supporting             | butter `#ffd36b`, periwinkle `#8fb3ff` | butter `#c9a24a`, periwinkle `#5f7fd0` |
| Success                | green on mint                          | mint on deep green                     |
| Tag                    | indigo on periwinkle tint              | light indigo on deep indigo            |

The accent is `#c4473d` (`--ds-coral-600`), one step darker than C1's coral `#e8574c`, so text and controls on it pass AA.

A field's placeholder is the one text below AA, at 3:1, so an example such as a username is not taken for a typed value. It only ever repeats or illustrates what the field's label says.

**Shelf colours**, Meeplewall's one extension, drawn from C1's palette. A shelf's colour fills its check and tints its count; its ink is the text on it:

| Shelf                    | Light                    | Dark                     |
| ------------------------ | ------------------------ | ------------------------ |
| Owned                    | coral 600, white ink     | coral 300, coral 950 ink |
| Preordered               | salmon 300, plum ink     | salmon 300, plum ink     |
| Wishlist, Want to buy    | butter 300, plum ink     | butter 300, plum ink     |
| Want to play             | periwinkle 300, plum ink | periwinkle 300, plum ink |
| Want in trade, For trade | green 300, green 900 ink | green 300, green 900 ink |
| Previously owned         | indigo 600, white ink    | indigo 200, plum ink     |

The two wish shelves share a colour, and so do the two trade shelves: related shelves read as one family, told apart by their labels.

**The box scene**, the clear colour of the 3D renderer, is the raised surface: blush in light, `#241c22` in dark. The renderer itself is not restyled.

## Type, shape and signatures

- **Type:** Comfortaa 700 for display and the wordmark, Ubuntu 400 and 500 for body text, self-hosted from `@fontsource` through `next/font` in `packages/ui`: Latin, and Latin Extended for names such as "Michał", loaded only where a page has one. Font sizes in `rem`, so text follows the reader's browser default; other lengths in `px`. Ubuntu has no bold, so emphasis is 500.
- **Shape:** pill controls (`999px`), surfaces at `24px`, inner corners `12px`.
- **Shadow:** a soft coral-tinted shadow on raised surfaces in light, none in dark.
- **Signatures:** duotone icons with a 2px stroke, and C1's confetti-dot band, which Meeplewall places on the site's own social image alone (`SiteOgImage`).

## How it is used

- **Colour:** the named values above; coral is the only accent, the shelf colours appear only where a shelf is named (its check, its count, an owned badge, a title card), on the picked button of a filter, where the six take turns, and on the home page's drawn shelf of blank boxes.
- **Icons with one meaning:** a link to another site ends in the external icon and opens a new tab; one round, outlined X, 44 px, closes whatever is open over or beside the page. The small X in a field or on a picked tag clears that alone.
- **Type:** two clearly different families, Comfortaa for display and Ubuntu for everything read; the scale is C1's four text sizes (14, 16, 20 and 32 px at the default root size).
- **Layout:** a sticky rail, then the column, then the open game's page beside it behind a divider the visitor drags; on a phone the game is a sheet over the column.

```
+--------+----------------+--------------------------+
| rail   | column of      || game page               |
| lookup | boxes          || box on its stage         |
| shelves| (open one      || title, facts, credits   |
| search | marked)        || description, expansions |
| sort   |                ||                          |
+--------+----------------+--------------------------+
```

- **The one memorable thing:** the box travelling from its slot in the column to the game page's stage, and back.

## Rules borrowed

From C1, so none is a `design-tells` finding (`ui-review`): one shape throughout (pill controls, surfaces at 24px), the coral-tinted offset shadow in light, and the confetti-dot band's radial gradients when it is placed.
