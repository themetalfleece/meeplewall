---
name: react-performance
description: >-
  React and Next.js performance rules, merged from Vercel's guidance with
  project rules and with the conflicts already resolved. Read before adding a
  useMemo or useCallback, before adding an import that could grow the client
  bundle, before writing an effect, and when a render feels slow. The precedence
  section matters: the React Compiler is on, so memoise by hand only where it
  cannot, or where a test holds the redraw.
upstream: vercel-labs/agent-skills
---

# React performance

Forked from the `react-best-practices` skill in `vercel-labs/agent-skills` (MIT, see `.agents/skill-lock.json`) and merged with project rules. The upstream rules were cut to the ones that apply to this stack (Next.js App Router and TanStack Query, with the React Compiler on) and rewritten.

## Precedence: where these rules win

**The React Compiler is on.** `apps/web/next.config.ts` sets `reactCompiler: true`, and `babel-plugin-react-compiler`, pinned to an exact version in `pnpm-workspace.yaml`, runs it over the client code of `next build` and `next dev`, `packages/ui` included. So a component or hook it compiles needs no `useMemo`, `useCallback` or `memo` of its own. Four things to know:

- **It skips what it cannot compile, without a word**, and the build passes. Two shapes stop it here: reading `thing.someRef` off a hook's result during render (destructure the result, so the ref is a variable of its own), and calling a function above its declaration from another function in the same hook (declare it first). `GameBoxViewer`, `SheetHandle`, `SplitDivider`, `CollectionWall` with its hook, `useGamePane` and `useSheetHandle` are skipped as of 2026-12-22, so their hand memoisation stays.
- **It keeps a mapped list as one piece**, so one changed entry redraws them all. `memo` on the entry is still what stops that (`CollectionView`).
- **Vitest runs the source uncompiled.** A test that counts redraws holds the hand memoisation, so it stays where such a test does: the collection's list and its `CollectionView`.
- **It costs JavaScript**: about 22 kB more gzipped on a collection, 17 kB on `/`, 10 kB on a game page, measured 2026-12-22. The heaviest route, a game in a collection, loads 267 kB of its 300.

- **A list a control re-derives as the visitor types** takes `useDeferredValue` for the query, `useMemo` for the derived list, and `memo()` on the list component, so the field answers at once and the list follows. The collection's rail does this (`useCollectionBrowser`).
- **Do not add `useCallback` unless you are passing the function to a memoised child.** A `useCallback` that exists to "avoid recreating the function" is noise.
- **Do not wrap a simple expression in `useMemo`.** If the result is a primitive and the computation is a comparison, a concatenation or an arithmetic step, the memo costs more than it saves.
- **Manual `memo()` wrappers are not a default.** Reach for one only after you have measured the re-render in a production build, where the compiler runs, or where a case above holds.

Client data fetching uses `@tanstack/react-query`, not SWR. Ignore any SWR-specific guidance; the data-fetching rules are in `.agents/skills/server-reads/SKILL.md`.

## Rules

Each rule is a file in `rules/<id>.md`.

Bundle size, which the client-JS budget enforces:

- `bundle-barrel-imports` - import directly, not through a barrel
- `bundle-dynamic-imports` - lazy-load heavy components
- `bundle-conditional` - load a module only when its feature activates
- `bundle-defer-third-party` - load analytics and logging after hydration

Waterfalls:

- `async-parallel` - `Promise.all` for independent operations
- `async-defer-await` - await in the branch that uses the value
- `async-suspense-boundaries` - stream around a slow read instead of blocking the shell

Server rendering:

- `server-cache-react` - deduplicate a read within one request
- `server-parallel-fetching` - compose components so fetches overlap
- `server-serialization` - minimise what crosses the RSC boundary

Re-renders:

- `rerender-derived-state-no-effect` - derive during render, never in an effect
- `rerender-functional-setstate` - use the updater form, with the analytics caveat
- `rerender-lazy-state-init` - pass a function to `useState` for expensive initial values
- `rerender-use-ref-transient-values` - a value the UI does not display belongs in a ref
- `rerender-move-effect-to-event` - interaction logic goes in the handler
- `rerender-no-inline-components` - a component declared inside another remounts on every render

Rendering:

- `rendering-no-inline-jsx-functions` - a project style rule, and the one most often broken
- `rendering-hydration` - what `suppressHydrationWarning` actually does

## Measuring

Enforce a first-load client-JS budget with a script that runs in CI on the production build. The project's root `AGENTS.md` names the command. What to do when it trips is in `.agents/skills/ci-workflows/SKILL.md`.
