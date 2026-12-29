# `vendor-sentry`

The Sentry SDK is imported only where an app starts it.

|          |                                                                            |
| -------- | -------------------------------------------------------------------------- |
| Runs on  | Everywhere but the files `biome.jsonc` lists for it, and `*.test.ts` files |
| Plugin   | `lint/plugins/vendor-sentry.grit`                                          |
| Suppress | `// biome-ignore lint/plugin/vendor-sentry: <reason>`                      |
| Rule doc | `.agents/skills/vendor-sentry/SKILL.md`                                    |

## Why

Every report passes one scrub that drops addresses, tokens and names before it is sent. A report sent straight through the SDK would go around it.

## Not allowed

```tsx
import * as Sentry from "@sentry/nextjs";

Sentry.captureException(error);
```

## Allowed

```tsx
import { logError } from "@/lib/errors/logger";

logError("Reading a collection failed", { error });
```

## How to fix

Report an error through `logError`, or a worker's `reportError`. The scrub is `@meeplewall/error-report`.

## Limits

It matches the module's name in any string. The list of files that start the SDK is in `biome.jsonc`, and a new one there needs the same scrub.
