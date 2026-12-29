---
title: Never use switch
tags: control-flow, exhaustiveness
---

## Never use switch

`switch` is not used anywhere in the codebase. Closed-set dispatch is an `if`/`return` chain: one `if` per member, in source order, then the `never` tail.

**Incorrect:**

```ts
switch (shippingMethod) {
  case "standard":
    return buildStandardShipment(options);
  case "express":
    return buildExpressShipment(options);
  default:
    throw new Error("unsupported");
}
```

**Correct:**

```ts
function buildShipment(
  shippingMethod: ShippingMethod,
  options: ShipmentOptions
): Shipment {
  if (shippingMethod === "standard") return buildStandardShipment(options);
  if (shippingMethod === "express") return buildExpressShipment(options);
  if (shippingMethod === "pickup") return buildPickupShipment(options);

  const unreachable: never = shippingMethod;
  throw new Error(`Unhandled shipping method: ${String(unreachable)}`);
}
```

The `never` assignment is the point. A `default` that throws compiles fine when a new member appears and fails at runtime; the `never` tail fails at compile time, at every site that has to decide.

See `exhaustive-dispatch` for which unions this applies to.
