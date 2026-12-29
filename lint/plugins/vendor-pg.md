# `vendor-pg`

`pg` is imported only by `packages/db`.

|          |                                                   |
| -------- | ------------------------------------------------- |
| Runs on  | Everywhere but `packages/db`                      |
| Plugin   | `lint/plugins/vendor-pg.grit`                     |
| Suppress | `// biome-ignore lint/plugin/vendor-pg: <reason>` |
| Rule doc | `.agents/skills/workspace-packages/SKILL.md`      |

## Why

One owner sets the pool's size and every timeout. A connection opened elsewhere would escape both and could hang a page.

## Not allowed

```tsx
import { Pool } from "pg";
```

## Allowed

```tsx
import { createDatabase } from "@meeplewall/db/database";
```

## How to fix

Use what `packages/db` exports, or add the export there.

## Limits

It matches the module's name in any string, so a dynamic `import()`, `require` and a mock are reported, and so is a string that only happens to say the same.
