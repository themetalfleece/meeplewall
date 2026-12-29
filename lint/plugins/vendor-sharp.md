# `vendor-sharp`

`sharp` is imported only by `packages/image-pipeline`.

|          |                                                                                             |
| -------- | ------------------------------------------------------------------------------------------- |
| Runs on  | Everywhere but `packages/image-pipeline` and `*.test.ts` files, which may inspect an output |
| Plugin   | `lint/plugins/vendor-sharp.grit`                                                            |
| Suppress | `// biome-ignore lint/plugin/vendor-sharp: <reason>`                                        |
| Rule doc | `.agents/skills/workspace-packages/SKILL.md`                                                |

## Why

Sharp loads a native binary, so every image that contains it must be built for the server's platform. One owner also keeps the limits on a hostile image in one place.

## Not allowed

```tsx
import sharp from "sharp";
```

## Allowed

```tsx
import { processCover } from "@meeplewall/image-pipeline/process-cover";
```

## How to fix

Use what `packages/image-pipeline` exports, or add the export there.

## Limits

It matches the module's name in any string, so a dynamic `import()`, `require` and a mock are reported, and so is a string that only happens to say the same.
