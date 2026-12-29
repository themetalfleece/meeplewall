# `no-conditional-spread`

No conditional spread inside an object literal.

|          |                                                                  |
| -------- | ---------------------------------------------------------------- |
| Runs on  | Every JavaScript and TypeScript file                             |
| Plugin   | `lint/plugins/no-conditional-spread.grit`                        |
| Suppress | `// biome-ignore lint/plugin/no-conditional-spread: <reason>`    |
| Rule doc | `.agents/skills/typescript-style/rules/no-conditional-spread.md` |

## Why

`...(isSized && { width })` hides which fields an object has, spreads `false` or an empty string without a word, and gives a type with optional fields that readers have to work out. A field set to `undefined` is on the page.

## Not allowed

```tsx
const game = { id, ...(isSized ? { width } : {}) };
const other = { id, ...(isSized && { width }) };
```

## Allowed

```tsx
const game = { id, width: isSized ? width : undefined };

const defaults = isPouch ? POUCH_DEFAULTS : BOX_DEFAULTS;
const shape = { ...defaults, id };
```

## How to fix

Set the field to `undefined`. To choose between two whole objects, name the chosen one first, then spread it.

## Limits

It sees a ternary or `&&` written in the spread itself. A condition hidden in a function call, `||` or `??` is not reported, and neither is a conditional spread in an array.
