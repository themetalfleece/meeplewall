# `no-chained-nullish`

No `??` chained over three or more values.

|          |                                                               |
| -------- | ------------------------------------------------------------- |
| Runs on  | Every JavaScript and TypeScript file                          |
| Plugin   | `lint/plugins/no-chained-nullish.grit`                        |
| Suppress | `// biome-ignore lint/plugin/no-chained-nullish: <reason>`    |
| Rule doc | `.agents/skills/typescript-style/rules/no-chained-nullish.md` |

## Why

A chain says which value wins and not why, and a reader cannot tell which candidate a bug came from. Named candidates behind early returns say both, and each can carry a comment.

## Not allowed

```tsx
const size = manualSize ?? versionSize ?? estimatedSize;
```

## Allowed

```tsx
function sizeOf({ manualSize, versionSize, estimatedSize }: Sizes): Size {
  if (manualSize != null) {
    return manualSize;
  }
  if (versionSize != null) {
    return versionSize;
  }

  return estimatedSize;
}

const label = name ?? "Unknown";
```

## How to fix

Name each candidate and return it behind an early `if`. Compare with `!= null` where 0, an empty string or `false` is a valid value.

## Limits

A single `??` is always fine. A chain split over two statements is not seen.
