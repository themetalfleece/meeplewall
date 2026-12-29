# `vendor-three`

`three` is imported only by `packages/renderer`.

|          |                                                      |
| -------- | ---------------------------------------------------- |
| Runs on  | Everywhere but `packages/renderer`                   |
| Plugin   | `lint/plugins/vendor-three.grit`                     |
| Suppress | `// biome-ignore lint/plugin/vendor-three: <reason>` |
| Rule doc | `.agents/skills/workspace-packages/SKILL.md`         |

## Why

three.js is the largest dependency in the browser. One owner keeps it behind the lazy load, so a page without a 3D box never downloads it, and keeps one place that frees GPU memory.

## Not allowed

```tsx
import { Mesh } from "three";
```

## Allowed

```tsx
import { GameBox } from "@meeplewall/renderer/GameBox";
```

## How to fix

Use what `packages/renderer` exports, or add the export there.

## Limits

It matches the module's name in any string, so the plain string `"three"` is reported too. Write the number another way.
