---
title: No chained ?? for multi-step selection
tags: selection, readability
---

## No chained `??` for multi-step selection

When selecting from several fallback candidates, assign each step to a named `const` and return it behind an early guard. Guard with `if (x != null) return x;` when `0`, `""` or `false` is a valid value, since `??` kept those and a truthiness test drops them.

A `??` chain hides both the priority order and what each step means. Named constants make each candidate self-documenting and let you put a comment on the one that needs it.

**Incorrect:**

```ts
const email = invoice.billingEmail ?? form.contactEmail ?? user.email ?? null;
```

**Correct:**

```ts
function resolveBillingEmail(): string | null {
  const invoiced = invoice.billingEmail;
  if (invoiced) return invoiced;

  const entered = form.contactEmail;
  if (entered) return entered;

  const registered = user.email;
  if (registered) return registered;

  return null;
}
```

A single `??` for one default is fine. It is the chain that is the problem.
