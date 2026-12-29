# `no-underscore-members`

No class member whose name starts with an underscore.

|          |                                                               |
| -------- | ------------------------------------------------------------- |
| Runs on  | Every JavaScript and TypeScript file                          |
| Plugin   | `lint/plugins/no-underscore-members.grit`                     |
| Suppress | `// biome-ignore lint/plugin/no-underscore-members: <reason>` |
| Rule doc | `.agents/skills/typescript-style/SKILL.md`                    |

## Why

An underscore asks readers to treat a member as private and nothing checks it. `#` and `private` are checked.

## Not allowed

```tsx
class Queue {
  private _jobs: string[] = [];
  constructor(private readonly _name: string) {}
}
```

## Allowed

```tsx
class Queue {
  readonly #jobs: string[] = [];
}

class Document {
  _id = "fixed by the database";
}
```

## How to fix

Drop the underscore and make the member `#private`. The name `_id` is exempt, since an outside system fixes it.

## Limits

It covers properties, methods and constructor parameter properties. Getters, setters, plain variables and object keys are not reported.
