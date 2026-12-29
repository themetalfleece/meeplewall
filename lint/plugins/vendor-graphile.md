# `vendor-graphile`

`graphile-worker` is imported only by `packages/jobs`.

|          |                                                         |
| -------- | ------------------------------------------------------- |
| Runs on  | Everywhere but `packages/jobs`                          |
| Plugin   | `lint/plugins/vendor-graphile.grit`                     |
| Suppress | `// biome-ignore lint/plugin/vendor-graphile: <reason>` |
| Rule doc | `.agents/skills/workspace-packages/SKILL.md`            |

## Why

Job names, keys, priorities and attempts are decided together. A job queued around that package could jump ahead of a visitor's or run twice.

## Not allowed

```tsx
import { run } from "graphile-worker";
```

## Allowed

```tsx
import { enqueueJob } from "@meeplewall/jobs/queue";
```

## How to fix

Use what `packages/jobs` exports, or add the export there.

## Limits

It matches the module's name in any string, so a dynamic `import()`, `require` and a mock are reported, and so is a string that only happens to say the same.
