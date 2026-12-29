# `vendor-lucide`

`lucide-react` is imported only by `packages/ui/src/Icon`.

|          |                                                       |
| -------- | ----------------------------------------------------- |
| Runs on  | Everywhere but `packages/ui/src/Icon`                 |
| Plugin   | `lint/plugins/vendor-lucide.grit`                     |
| Suppress | `// biome-ignore lint/plugin/vendor-lucide: <reason>` |
| Rule doc | `.agents/skills/workspace-packages/SKILL.md`          |

## Why

One list of the icons in use keeps the set consistent, and changing the library touches one file.

## Not allowed

```tsx
import { CheckIcon } from "lucide-react";
```

## Allowed

```tsx
import { CheckIcon } from "@meeplewall/ui/Icon";
```

## How to fix

Use what `packages/ui/src/Icon` exports, or add the export there.

## Limits

It matches the module's name in any string, so a dynamic `import()`, `require` and a mock are reported, and so is a string that only happens to say the same.
