---
title: Import directly, not through a barrel
impact: CRITICAL
tags: bundle, imports
---

## Avoid barrel file imports

A barrel re-exports a whole directory. Importing one symbol from it can pull the entire directory into the bundle, because the bundler cannot always prove the rest is unused.

The UI package exposes named subpaths precisely so this does not happen.

**Incorrect:**

```ts
import { Button, Dialog } from "@scope/ui";
```

**Correct:**

```ts
import { Button } from "@scope/ui/molecules/Button";
import { Dialog } from "@scope/ui/organisms/Dialog";
```

**A third-party library that only ships a barrel is handled in the Next.js config, not at the call site.** List it under the framework's package-import optimisation, which rewrites the barrel import to direct ones at build time, and keep importing from the package root. Deep paths into a library's `dist/` often carry no type declarations, so they compile as `any` or fail under strict settings. Read the installed docs for the option's current name (`.agents/skills/nextjs/SKILL.md`).

**The project writes no barrels of its own**, in a package, a feature or a component folder: the `exports` map gives each module its path, and `noBarrelFile` fails on a re-export file. Two files are the exception, each with a Biome override or suppression that says so: the UI package's icon list (`Icon.ts`), which re-exports a tree-shakeable library by name, and the entry of a generated API client's domain wrapper (`.agents/skills/shared-libraries/SKILL.md`).
