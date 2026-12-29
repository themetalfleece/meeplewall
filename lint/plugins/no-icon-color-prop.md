# `no-icon-color-prop`

No `color` prop on an icon.

|          |                                                            |
| -------- | ---------------------------------------------------------- |
| Runs on  | `*.tsx` files in `apps/web` and `packages/ui`              |
| Plugin   | `lint/plugins/no-icon-color-prop.grit`                     |
| Suppress | `// biome-ignore lint/plugin/no-icon-color-prop: <reason>` |
| Rule doc | `.agents/skills/ui-primitives/SKILL.md`                    |

## Why

The icon library's `color` takes any string, so a token's name compiles and draws nothing. Its strokes already follow `currentColor`.

## Not allowed

```tsx
<StarIcon color="accent" />;
```

## Allowed

```tsx
<StarIcon className={styles.star} />;
```

## How to fix

Give the icon a `className` whose rule sets `color` to a token.

## Limits

It knows an icon by a name ending in `Icon`. One rendered under another name is not seen.
