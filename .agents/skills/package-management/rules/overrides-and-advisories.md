---
title: Overrides and advisories
tags: overrides, advisories, security
---

## Overrides and advisories

**Prefer a catalog bump over an override.** Most advisories clear by re-resolving inside ranges already declared, which is the change a reviewer can reason about. Reach for an override only when the parent has shipped no fix.

**Renovate never creates an override, only updates existing ones.** Its pnpm updater bails when the key is absent, and `transitiveRemediation` was removed from Renovate entirely. So a transitive dependency its parent pins, the only case an override is for, is the one case Renovate cannot fix on its own. Adding the entry is a human step; keeping it current is not.

**`pnpm audit --fix override` is a discovery tool, not an automation.** It writes one entry per advisory rather than per package, every key shaped as the vulnerable window forbidden below, adds matching `minimumReleaseAgeExclude` entries, and can name a target that does not exist on the registry. Run it to see what it finds, then write the entries by hand.

**An override's key must be a fixed boundary, never a version window.** Renovate maintains only the value: it takes the whole key as the dependency name and rewrites the value alone.

- Written as the vulnerable window, `"axios@<1.18.0": ">=1.18.0 <2"`, the override lifts the tree above its own selector, stops matching anything, and leaves the next advisory in that line unpatched behind a security PR whose diff looks like a fix.
- Write the key as the breaking boundary and put the floor in the value: `"axios@<2": ">=1.18.0 <2"`, or below 1.0 where the boundary is the minor, `"sharp@<0.36": ">=0.35.4 <0.36"`. Key and value then share an upper bound and only the floor ever changes.
- When the tree also holds an older major of the same package, bound the key to the line instead, `"ws@^8": ">=8.21.0 <9"`, or the override forces that copy across a major too.
- Cross a major only when the older line has no fixed release, and say so in the override's comment, naming the advisory. CI passing is then the only evidence the parents survive it.

**Before calling a crossing unsafe, check whether the parent loads the package at all.** A declared dependency is not an import. A parent can declare a package its published `dist/` never imports, and then forcing that package across a major, or onto an ESM-only release, breaks nothing. Grep the parent's tarball for the specifier, then grep the app's `.next/` after a build for a string unique to the package, beside a control string from the parent that does ship. An `ignoreGhsas` entry is right only when the package really runs.

**A two-sided override value moves by lockfile, not by floor.** `bump` degrades to `widen` for a range with more than one comparator, so an alert against `">=1.18.0 <2"` updates the lockfile and leaves the text alone. That is fine: pnpm resolves the highest version in range, and the lockfile is what ships. `bump` still moves one-sided floors (`">=14.0.0"`).

**Overrides never take a major.** A rule after the security pins disables them. A major is outside the line the key pins by construction, and Renovate widens a two-sided value badly: it can propose `">=3.1.2 <4"` to `"<5"`, dropping the floor while the key still says `<4`. Moving an override to a new major means rewriting its key by hand.

**Every override must earn its place.** Before adding or keeping one, delete it, reinstall and re-audit. If the advisory does not come back, the tree already resolves a patched version and the entry is dead config that Renovate will churn.

**Before pinning a transitive advisory, check whether the package should be installed at all.** `autoInstallPeers` installs every required peer, so a web-only SDK that declares `react-native` as a required peer pulls in React Native and Metro as production dependencies, with their advisories. The fix is a `packageExtensions` entry marking the peer optional, after checking that only the package's `.native.js` entries import it. Run `pnpm why -r <advisory package>` and read the path before writing an override. pnpm keeps a peer it has already resolved, so an extension like this only takes effect on a resolve from scratch: delete `pnpm-lock.yaml` and every `node_modules`, then run `pnpm install --lockfile-only`. With `node_modules` still present, pnpm rebuilds the old lockfile from it.

**`ignoreGhsas` is for advisories that cannot be pinned, not inconvenient ones.** Every entry carries a comment saying why: no published fix, or a fix that forces a major onto a dependency the project does not control. An entry only mutes `pnpm audit`; GitHub still tracks the advisory and Renovate still opens a security PR when a patched version publishes, which is what clears a long-running ignore. Review the list when one of those PRs arrives.

The audit workflow that reports all this on a PR is in `.agents/skills/ci-workflows/SKILL.md`.
