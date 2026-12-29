# `vendor-aws`

`@aws-sdk/*` is imported only by `packages/storage`.

|          |                                                    |
| -------- | -------------------------------------------------- |
| Runs on  | Everywhere but `packages/storage`                  |
| Plugin   | `lint/plugins/vendor-aws.grit`                     |
| Suppress | `// biome-ignore lint/plugin/vendor-aws: <reason>` |
| Rule doc | `.agents/skills/workspace-packages/SKILL.md`       |

## Why

The site stores images on R2 and locally on minio. One owner knows the differences, the timeouts and the keys' shape.

## Not allowed

```tsx
import { S3Client } from "@aws-sdk/client-s3";
```

## Allowed

```tsx
import { createStorage } from "@meeplewall/storage/storage";
```

## How to fix

Use what `packages/storage` exports, or add the export there.

## Limits

It matches the module's name in any string, so a dynamic `import()`, `require` and a mock are reported, and so is a string that only happens to say the same.
