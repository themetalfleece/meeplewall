# `object-params`

A boolean parameter, or two parameters of the same primitive type, becomes one options object.

|          |                                                          |
| -------- | -------------------------------------------------------- |
| Runs on  | Every JavaScript and TypeScript file                     |
| Plugin   | `lint/plugins/object-params.grit`                        |
| Suppress | `// biome-ignore lint/plugin/object-params: <reason>`    |
| Rule doc | `.agents/skills/typescript-style/rules/object-params.md` |

## Why

`store(id, true)` and `resize(600, 400)` say nothing at the call site, and swapping two numbers still compiles.

## Not allowed

```tsx
function resize(width: number, height: number) {}
function store(id: number, force: boolean) {}
```

## Allowed

```tsx
function resize({ width, height }: { width: number; height: number }) {}
function store(id: number, name: string) {}
```

## How to fix

Take one object and name its fields.

## Limits

It reads annotations only: `string` and `string`, `number` and `number`, or any `boolean`. Two aliases of the same type, and parameters typed only by a default (`(isOn = false)`), are left to review.
