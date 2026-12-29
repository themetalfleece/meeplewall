---
title: No conditional object spread
tags: objects, readability
---

## No conditional object spread for optional fields

Never build an object literal with `...(cond ? { key: value } : {})`. It hides keys behind a spread, so the object's full shape is no longer readable at a glance.

**Incorrect:**

```ts
const query = {
  customerId,
  ...(status ? { status } : {}),
  ...(limit !== undefined ? { limit } : {}),
};
```

**Correct**, when the key may be present as `undefined`:

```ts
const query = {
  customerId,
  status: status ?? undefined,
  limit,
};
```

**Correct**, when the record must actually drop absent keys, as for query params or analytics payloads:

```ts
import { omitUndefined } from "@scope/core/object";

const query = omitUndefined({
  customerId,
  status,
  limit,
});
```

Assigning in an `if` block after the literal is also fine. The rule is only that the literal shows every key it can carry.

## The helper

`omitUndefined` is a small helper from the shared core package (`@scope/core/object`). It drops entries whose value is `undefined` and keeps everything else, including `null`, `0`, `false` and `""`. A project without it adds this:

```ts
type Defined<T> = { [K in keyof T]?: Exclude<T[K], undefined> };

export function omitUndefined<T extends Record<string, unknown>>(record: T) {
  const kept = Object.entries(record).filter(
    ([, value]) => value !== undefined
  );
  return Object.fromEntries(kept) as Defined<T>;
}
```

The return type makes every key optional, because a key whose value was `undefined` at runtime is gone from the result.
