---
title: Never nest ternaries
tags: control-flow, readability
---

## Never nest ternaries

One ternary is fine. Nesting one inside another is not: the reader has to hold two conditions at once to know which arm produced the value.

Extract a function with clear `if`/`return` paths instead.

**Incorrect:**

```ts
const label = isPending
  ? "Pending"
  : isFailed
    ? "Failed"
    : isExpired
      ? "Expired"
      : "Complete";
```

**Correct:**

```ts
function describeStatus(status: PaymentStatus): string {
  if (status.isPending) return "Pending";
  if (status.isFailed) return "Failed";
  if (status.isExpired) return "Expired";

  return "Complete";
}

const label = describeStatus(status);
```

The extracted function also gives the branch set a name, which is usually the thing the call site actually wanted to say.
