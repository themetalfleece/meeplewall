---
name: package-management
description: >-
  Dependency rules for a pnpm workspace. Read before adding, moving or upgrading
  any dependency, and before importing a heavy third-party SDK anywhere. Covers
  the four catalogs and why every version lives in pnpm-workspace.yaml rather
  than a manifest, why an isolated SDK lives in exactly one package, when to
  take an underlying library instead, why context-bearing libraries are peer
  deps everywhere else, overrides, and injectWorkspacePackages. Also before
  touching renovate.jsonc, reviewing a Renovate PR, or acting on a security
  advisory.
---

# Package management

Install the **latest version** of a package, and put the version in a catalog rather than the manifest: `pnpm add --save-catalog` for something that ships, `pnpm add -D --save-catalog-name=dev` for tooling. See "Catalogs" below, which is the rule the rest of this file assumes.

For root scripts targeting the app (`dev`, `build`, `start`, `lint`), use `pnpm -C apps/web ...` rather than `pnpm --filter @scope/web ...`, which avoids extra workspace resolver process layers during Next.js execution.

Project values (the package scope, which package owns which SDK, the admin team) come from the project's root `AGENTS.md`.

## Rule files

Read the one that matches:

- `renovate-updates` - the config, the release-age floor, and handling a Renovate PR
- `overrides-and-advisories` - acting on an advisory, and writing or removing an override

## An isolated SDK lives in exactly one package

Heavy or identity-sensitive third-party SDKs (ones that are large, hold a session, or rely on class or context identity) are direct `dependencies` of exactly one workspace package. That is the one concrete copy.

No other workspace package, and not the app, may list them in `dependencies`, `devDependencies` or `peerDependencies`.

Consumers go through the owning package for everything: hooks, provider mounting, and re-exported SDK primitives on a named subpath (`@scope/<package>/sdk`). One owner is what lets the package route a call to whichever SDK is active without the caller knowing, and what keeps the SDK code-split.

Direct imports of those SDKs anywhere else are blocked at lint by a `noRestrictedImports` pattern in the root Biome config, which an override lifts for the owning package alone. Replace them with the equivalent re-export.

A workspace that never reaches a browser (Node-side deploy scripts, say) may be a deliberate carve-out. Give it an override that says so, since a carve-out nobody wrote down rests on memory.

### Taking the underlying library instead

When a package needs a primitive an SDK happens to bundle rather than the SDK itself, depend on the library that primitive comes from. Reaching for the owning package to get at it drags the whole SDK in, and from a package the owner already depends on it is a cycle rather than a heavy import.

Such a library goes in `catalog:pinned` at the exact version the SDK resolves, read off that SDK rather than off npm. A range would let the two drift onto separate copies, which is the cost the direct dependency was meant to avoid.

## Context-bearing libraries are peer deps

For libraries that rely on React Context identity (`@tanstack/react-query`, `react`, `react-dom`, `next`), declare them in `peerDependencies`, and only `peerDependencies` for production deps, in every `packages/*` and `features/*` workspace package.

The app is the **only** place they appear in `dependencies`. That is the single concrete copy.

A package needing one for its own tests may also list it in `devDependencies`.

Never put these in `dependencies` of a workspace package. That creates a second on-disk copy, a different `QueryClientContext` identity, and hooks that break at runtime.

## Pin drifting SDKs with `overrides`

One SDK's transitive peer deps can resolve an older patch of a library than the version the workspace declares. Two on-disk copies break class identity, and it tends to surface as a TypeScript error about a private property rather than as a duplicate warning.

`overrides` in **`pnpm-workspace.yaml`** pins any library that drifts this way. Its value is `catalog:`, never a literal range. An override also rewrites the workspace's own specifier, so a literal range left behind when Renovate bumps the catalog silently loosens the floor back to the old one, and Renovate is configured not to rewrite override values (the security pins rule holds them with `update-lockfile`).

Verify with `pnpm why -r <lib>`: a single resolved version means the override took.

## `injectWorkspacePackages: true` is required

It goes in `pnpm-workspace.yaml`. pnpm reads only registry, auth and network settings from `.npmrc` and ignores this one there without a warning.

Without it, when the app consumes a workspace package that consumes another, the symlinked workspace tree resolves the inner package's own `node_modules` and picks up its devDep copy of context-bearing libraries.

With injection on, every workspace dep is hardlinked into the consumer's pnpm virtual store, so all peer deps resolve through the host app's tree.

Verify with `pnpm why -r <lib>`: there should be a single runtime peer context. A separate test-only context for devDeps is fine.

**Injection copies rather than symlinks.** After editing a workspace package's source, re-run `pnpm install` or the consuming dev server keeps serving the stale copy.

## Catalogs

**Third-party versions live in `pnpm-workspace.yaml`, never in a manifest.** Every non-`workspace:*` entry in a `package.json` is a bare `catalog:` reference, so two manifests cannot disagree about a library.

Four catalogs, split by what the version **means** rather than by which field it appears in:

| Catalog          | Holds                                                                                                                       |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `catalog:`       | Everything that can reach production, with the version the project builds and tests against as the floor (`react: ~19.3.1`) |
| `catalog:pinned` | Ships too, but exact because another dependency already resolves it at that version                                         |
| `catalog:dev`    | Build and test tooling that never ships                                                                                     |
| `catalog:peers`  | The deliberately wider range a workspace package accepts from its host (`react: ^19.0.0`), used only in `peerDependencies`  |

What ships is the default catalog plus `pinned`. `pinned` is split out because those versions are not the project's to choose: a bump follows the dependency that sets the pin, so a range there is a bug.

**Default-catalog entries are ranges, never exact pins.** The lockfile already makes builds reproducible, so an exact pin only keeps a package out of lock file maintenance, and then a security patch waits for an advisory and its own Renovate PR. `next`, `react` and `react-dom` take `~`: lock file maintenance picks up their patches weekly, while a minor, where Next changes caching and build behaviour, still arrives as its own reviewed bump. `react` and `react-dom` share one range, since React requires the two on the same patch. Exact versions belong in `catalog:pinned` only.

A package that ships **and** is a workspace's test copy (`react`, `react-dom`, `next`, `@tanstack/react-query`) stays in the default catalog and is referenced as `catalog:` from both fields. A `dev` entry too would mean two ranges for one library, and the test copy has to be the shipped one.

A package that exports a build-config file, such as a PostCSS config, lists what that file imports in `dependencies`, because the app loading it must resolve them. Their versions stay in the dev catalog, since nothing of them reaches the browser.

### Adding one

```bash
pnpm add --save-catalog <pkg>                  # ships
pnpm add -D --save-catalog-name=dev <pkg>      # tooling
pnpm add --save-catalog-name=pinned <pkg>@<exact version>   # matches another dependency's copy
```

**`catalogMode: strict` in `pnpm-workspace.yaml` is the backstop.** A plain `pnpm add` then writes the version to the default catalog, and fails when the catalog already holds a range the version is outside of. It cannot tell tooling from what ships, so `--save-catalog-name=dev` (or `pinned`) still has to be passed.
