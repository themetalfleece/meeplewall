# `no-switch`

No `switch` statements. Closed-set dispatch is an `if` and `return` chain that ends in a `never` assertion.

|          |                                                      |
| -------- | ---------------------------------------------------- |
| Runs on  | Every JavaScript and TypeScript file                 |
| Plugin   | `lint/plugins/no-switch.grit`                        |
| Suppress | `// biome-ignore lint/plugin/no-switch: <reason>`    |
| Rule doc | `.agents/skills/typescript-style/rules/no-switch.md` |

## Why

A `switch` with a `default` still compiles when its union grows, so a new member silently takes the default path. A chain ending in `const unreachable: never = value` fails to compile everywhere that has to decide about the new member.

## Not allowed

```tsx
function labelOf(shape: PackageShape): string {
  switch (shape) {
    case "tube":
      return "Tube";
    default:
      return "Box";
  }
}
```

## Allowed

```tsx
function labelOf(shape: "tube" | "box"): string {
  if (shape === "tube") {
    return "Tube";
  }
  if (shape === "box") {
    return "Box";
  }

  const unreachable: never = shape;
  throw new Error(`Unknown shape: ${String(unreachable)}`);
}

// A lookup table is fine when every member only maps to a value.
const LABELS: Record<"tube" | "box", string> = { tube: "Tube", box: "Box" };
```

## How to fix

Write one `if` per member, in the union's source order, each returning, then the `never` tail. `exhaustive-dispatch.md` beside the rule doc says which unions need the tail.

## Limits

It matches the statement and not its purpose, so `switch (true)` is reported too.
