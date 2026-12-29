# `no-type-assertion`

No `as` cast and no `<Type>value` assertion. `as const` is allowed.

|          |                                                           |
| -------- | --------------------------------------------------------- |
| Runs on  | Every JavaScript and TypeScript file                      |
| Plugin   | `lint/plugins/no-type-assertion.grit`                     |
| Suppress | `// biome-ignore lint/plugin/no-type-assertion: <reason>` |
| Rule doc | `.agents/skills/typescript-style/SKILL.md`                |

## Why

An assertion tells the compiler to stop checking. BGG's answers, database JSON and files change shape without telling us, and a cast lets the wrong shape travel until it breaks somewhere else.

## Not allowed

```tsx
const game = JSON.parse(text) as Game;
const other = <Game>value;
```

## Allowed

```tsx
const game = gameSchema.parse(JSON.parse(text));
const KINDS = ["cover", "thumb"] as const;
```

## How to fix

Parse outside data with a schema at the boundary and use its inferred type. Inside the code, narrow with a type guard, or check a literal with `satisfies`.

## Limits

It sees syntax only. A value typed `any` by a library passes, and so does the `!` assertion, which Biome's own `noNonNullAssertion` covers.
