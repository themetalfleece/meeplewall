# 0010. Tooling: Node 26, pnpm 12, TypeScript 7, Biome, turbo

- **Date:** 2026-12-15
- **Status:** accepted

## Context

The repo ran Node 24, pnpm 11, TypeScript 6, ESLint and Prettier with `pnpm -r`, while the skills tree assumes Biome and turbo.

## Numbers on the day

- Ten workspaces.
- typescript-eslint's `no-unsafe-*` rules are in use and have no Biome equivalent.

## Options

|                                | Biome and turbo                                 | Keep ESLint, Prettier, pnpm -r |
| ------------------------------ | ----------------------------------------------- | ------------------------------ |
| Meets which numbers            | Matches the skills; one fast tool; cached tasks | Strongest type-aware lint      |
| Fails or strains which numbers | Loses the type-aware `no-unsafe-*` rules        | Diverges from the skills tree  |
| New things to operate          | turbo config                                    | Nothing                        |
| Cost at the stated volume      | None                                            | None                           |
| What breaks when it is down    | -                                               | -                              |
| Cost to change later           | Medium                                          | Low                            |

## Decision

Node 26 LTS, pnpm 12, TypeScript 7, Biome as the only formatter and linter with the tree's GritQL plugins, turbo for tasks, the tree's git hooks, Renovate, the security audit and the source-marker check.

## Consequences

Schemas at every boundary carry the weight `no-unsafe-*` carried; a project GritQL plugin bans `as` casts, which typescript-eslint did before. TypeScript 7 falls back to 6 if a dependency blocks it; Next.js 16.5 builds and typechecks with it.

Packages keep building to `dist/`, so turbo's checks depend on `^build` rather than the tree's `transit` task: the workers run on plain Node, which does not strip types from packages under `node_modules`. Every package export is a subpath; root barrels are gone. Node 26 ships no corepack, so pnpm is installed by `pnpm/action-setup` in CI and by `npm install --global` in the Dockerfiles.

## Revisit when

Biome gains type-aware rules, or TypeScript 7 blocks a dependency.
