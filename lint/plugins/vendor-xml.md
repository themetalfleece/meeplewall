# `vendor-xml`

`fast-xml-parser` is imported only by `packages/boardgamegeek`.

|          |                                                    |
| -------- | -------------------------------------------------- |
| Runs on  | Everywhere but `packages/boardgamegeek`            |
| Plugin   | `lint/plugins/vendor-xml.grit`                     |
| Suppress | `// biome-ignore lint/plugin/vendor-xml: <reason>` |
| Rule doc | `.agents/skills/workspace-packages/SKILL.md`       |

## Why

BGG's XML needs particular parser options, and its values arrive as strings, lists or nothing. One owner parses it into checked types.

## Not allowed

```tsx
import { XMLParser } from "fast-xml-parser";
```

## Allowed

```tsx
import { createBggThingClient } from "@meeplewall/boardgamegeek/thing";
```

## How to fix

Use what `packages/boardgamegeek` exports, or add the export there.

## Limits

It matches the module's name in any string, so a dynamic `import()`, `require` and a mock are reported, and so is a string that only happens to say the same.
