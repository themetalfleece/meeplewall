---
name: typescript-style
description: >-
  The worked examples behind the project's TypeScript style rules. Read when you
  need to see what a rule looks like in practice, when a review cites one, or
  when you are about to write a branch, a fallback chain, an options object or an
  import that one of them governs. AGENTS.md states each rule in one line; the
  rule files here show the incorrect and correct forms.
---

# TypeScript style

The project's root `AGENTS.md` states each rule in one line, which is enough to follow most of the time. Open a rule file here when you want the reasoning or a worked example.

## Rules

Control flow:

- `no-nested-ternary` - extract a function with `if`/`return` instead of nesting
- `no-switch` - closed-set dispatch is an `if` chain with a `never` tail
- `exhaustive-dispatch` - which unions are in scope and how to make a new member fail compilation

Signatures and selection:

- `object-params` - two same-typed parameters, or any boolean, means one options object. The `object-params` plugin flags a boolean parameter and two `string` or two `number` parameters
- `no-chained-nullish` - name each fallback candidate and return it behind an early guard
- `no-conditional-spread` - construct the object explicitly, or use `omitUndefined`

Structure:

- `import-boundaries` - never `../../`, and which alias to reach for
- `blank-line-grouping` - separate reading, deriving and returning

## Conventions with no example needed

These need no expansion:

- **Every source file is TypeScript**: application code, scripts, tool configs and one-off helpers. `.ts`, `.tsx` or `.mts`, never `.js`, `.mjs` or `.cjs`. Node runs TypeScript directly, so a small script has no excuse.
- Full variable names. `destinationAddress`, not `destAddr`. Callback parameters included.
- `private` or `#` for class fields, never an underscore prefix.
- `clsx` for merging class names, never string concatenation.
- Types in `.types.ts`, never inline in `.component.tsx` or `.hooks.ts`. The `types-in-types-file` plugin enforces it.
- TSDoc on exported functions and non-trivial helpers. Skip it for obvious one-liners.
- No issue IDs anywhere in source.
- **Never use a deprecated API**: an export, overload, parameter, option or property marked `@deprecated`, in a dependency or in the project. Use the replacement the notice names, adding the package it points to if needed. Biome's `noDeprecatedImports` fails on a deprecated export. It cannot see a deprecated overload, parameter or option (`parser.parse(text, true)`, whose `validationOptions` argument is deprecated), so read the `.d.ts` of the call you write and treat the editor's strikethrough as an error. A dependency upgrade that deprecates something the code uses replaces it in the same change.
- Import order belongs to Biome. Its import organiser orders `react`, then `next`, then Node and third-party modules, then aliased and relative imports, with CSS modules last. It sorts the keys of JSON files as well, except `package.json`, where the order of `exports` conditions has meaning, `biome.jsonc` and `renovate.jsonc`. Never hand-order either, and never raise ordering in review: `pnpm format` settles it, because it runs `biome check --write --linter-enabled=false`. Plain `biome format` sorts neither.

## Browser built-ins

Code that can run in the browser uses only built-ins every target browser has. With no browserslist set, the floor is Next's default: Chrome and Edge 111, Firefox 111, Safari 16.4 (`supported-browsers.md` under `node_modules/next/dist/docs/`). Next polyfills none of the newer ES built-ins, so a method such as `String.prototype.isWellFormed` (Firefox 119) throws on render there. Check the version a method shipped in before using it in shared or client code.

## Writing a lint rule

Biome lints and formats everything but the agents tree, which keeps its upstream's format. There is no ESLint and no Prettier. Most rules above are enforced by the root `biome.jsonc`, in one of two ways.

**Use a built-in rule when one exists.** `noRestrictedImports` for import bans, `noNestedTernary`, `noProcessEnv`, `noConsole`, `noJsxPropsBind` for inline functions in JSX, `noRestrictedGlobals`. Run `biome explain <rule>` for its options. Check there before writing anything custom.

**Otherwise write a GritQL plugin** in `lint/plugins/`, list it under `plugins` in the config, write a `.md` of the same name beside it (what it bans, why, an example of each, how to fix it, what it misses), and give it a flagged and an allowed case in `lint/plugins.test.mts`, which fails without either. A plugin is a pattern over syntax nodes plus a `register_diagnostic` call. The existing files are the reference. Four things go wrong when adding one:

- **A plugin sees syntax, not types and not comments.** A ban on `record[key]` is bypassed by the first cast or destructure, so match each route to the value: direct access, access behind `!`, `as` or `satisfies`, and a rebinding. Say in the message that a rebinding or a cast is not a way round the rule. A rule about comment text cannot be a plugin at all: `lint/check-source-markers.mts` covers work markers and issue keys by reading the files.
- **A regex inside a pattern may not capture.** Every group is `(?:...)`. A capturing group fails the plugin at run time, on every file, with an error about matched variables. Lookahead is not supported either: express an exception as a second, negated match.
- **Match a node kind when a code snippet does not match.** A backtick snippet with metavariables works for expressions (`` `$a ?? $b ?? $c` ``). For a statement or a JSX element, match the node (`JsSwitchStatement()`, `JsxSelfClosingElement()`) and narrow it with a regex on its text.
- **Never rely on a plugin before its cases in `lint/plugins.test.mts` pass.** A plugin that fails to compile stops the whole lint run, and one that matches nothing passes silently.

**An override replaces a rule's options whole.** A block under `overrides` that sets `noRestrictedImports` for some files drops every base pattern for those files. Restate the bans that still hold there. That is how the UI package is allowed the libraries everything else is banned from importing.

**A suppression says why.** `// biome-ignore lint/<group>/<rule>: <reason>` on the line above, with a reason a reviewer can check. A suppression with no reason is a finding.

## Related

- Comment and prose style: `.agents/skills/writing-style/SKILL.md`
- When to reach for a class: `.agents/skills/data-modeling/SKILL.md`
- Where a file goes: `.agents/skills/component-structure/SKILL.md`
