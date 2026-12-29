---
title: Use object params for ambiguous signatures
tags: signatures, readability
---

## Use object params for ambiguous signatures

If a function or method has two or more parameters of the same type, or any boolean parameter, wrap them in a single options object so call sites are self-documenting.

Positional arguments of the same type are silently swappable. The compiler cannot help, and the bug reaches production looking like a data problem.

**Incorrect:**

```ts
isDeliverySupported(
  originCountry,
  originPostcode,
  destinationCountry,
  destinationPostcode
);
formatAmount(value, true);
```

**Correct:**

```ts
isDeliverySupported({
  originCountry,
  originPostcode,
  destinationCountry,
  destinationPostcode,
});
formatAmount({ value, truncate: true });
```

The boolean case matters just as much: `formatAmount(value, true)` tells the reader nothing about what `true` selects.

Class constructors follow the same rule, so the call site reads `new Invoice({ order, payments })`.
