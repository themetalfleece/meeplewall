# `types-in-types-file`

No type or interface declared in a component or hooks file.

|          |                                                             |
| -------- | ----------------------------------------------------------- |
| Runs on  | `*.component.tsx` and `*.hooks.ts`                          |
| Plugin   | `lint/plugins/types-in-types-file.grit`                     |
| Suppress | `// biome-ignore lint/plugin/types-in-types-file: <reason>` |
| Rule doc | `.agents/skills/typescript-style/SKILL.md`                  |

## Why

A type shared by a component, its hooks and its data functions has one place to be found. Declared in the component it pulls React into whatever imports it.

## Not allowed

```tsx
// GameCard.component.tsx
interface GameCardProps {
  name: string;
}
```

## Allowed

```tsx
// GameCard.types.ts
export interface GameCardProps {
  name: string;
}
```

## How to fix

Move the declaration to the sibling `.types.ts` file, and import it with `import type`.

## Limits

It reports every `type` and `interface`, a private one included. An inline object type in a signature is allowed.
