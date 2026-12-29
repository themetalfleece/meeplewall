# packages/config

`@meeplewall/config`: the TypeScript base every workspace extends. A change here changes every package, so run the whole gate from the repo root. Lint and format config is the root `biome.jsonc`, not this package (`.agents/skills/workspace-packages/`).

## Rules

- **Never set `noEmit` in `tsconfig.base.json`.** The base enables `declaration`, `declarationMap` and `sourceMap` so a package that builds with `tsc` actually emits. With `noEmit` there, every `tsc` build becomes a no-op that still exits 0. Packages suppress emit per invocation with `tsc --noEmit`.
- **The strict flags stay on**: `strict`, `noUncheckedIndexedAccess`, `noImplicitOverride`, `exactOptionalPropertyTypes`.
- **Stay framework-agnostic.** No Next.js or React settings here; an app adds those in its own `tsconfig.json`.
- A new export goes in both `exports` and `files` in `package.json`.
