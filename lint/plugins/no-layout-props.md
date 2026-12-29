# `no-layout-props`

No layout props on a component: `display`, `direction`, `justifyContent`, `alignItems`, `wrap`, `gap`.

|          |                                                         |
| -------- | ------------------------------------------------------- |
| Runs on  | `*.tsx` files in `apps/web` and `packages/ui`           |
| Plugin   | `lint/plugins/no-layout-props.grit`                     |
| Suppress | `// biome-ignore lint/plugin/no-layout-props: <reason>` |
| Rule doc | `.agents/skills/ui-primitives/SKILL.md`                 |

## Why

Layout lives in the CSS module, where it can answer to a media query and use the spacing tokens. A layout prop puts half of it in the markup.

## Not allowed

```tsx
<Stack direction="row" gap={2} />;
```

## Allowed

```tsx
<div className={styles.row} />;
<svg direction="ltr" />;
```

## How to fix

Give the element a `className` and write the layout in its CSS module, with a spacing token for `gap`.

## Limits

It matches prop names on any capitalised element, whatever they mean there. A lowercase element is never reported.
