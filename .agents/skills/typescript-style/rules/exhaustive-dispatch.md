---
title: Closed-set dispatch must be exhaustive
tags: exhaustiveness, unions, boundaries
---

## Closed-set dispatch must be exhaustive, never a ternary

### Which unions are in scope

The ones the wire or the config can grow: a `ShippingMethod` (`"standard"` / `"express"` / `"pickup"`), an `InvoiceStatus` an API returns, a payment-provider discriminant.

Any branch on a member of one, or any function that _produces_ one such as `Order.shippingMethodFor`, tests every member with an `if` and tails out through a `never` assertion. A new member then fails compilation at every site that has to decide about it.

A ternary, or an `if` chain whose last branch is a bare fallthrough, silently routes a newly added member down the old path.

**Not in scope:** a union the app owns that nothing outside the repo can extend, such as `AddressKind`, a form's billing and delivery address fields. A plain two-way read there is fine.

### Deliberately invalid fixtures

A test that feeds an out-of-union value needs `@ts-expect-error`, which documents that the invalidity is the point of the test.

### When a runtime set is also needed

Where an in-scope union needs a **runtime** set as well (a boundary type guard, a TypeBox literal union), derive it from a `Record<TheUnion, true>` rather than hand-listing the members twice. The record is what fails to compile when the union grows.

**Incorrect:**

```ts
export type ShippingMethod = "standard" | "express" | "pickup";

export function isShippingMethod(value: string): value is ShippingMethod {
  return value === "standard" || value === "express" || value === "pickup";
}
```

**Correct:**

```ts
const SHIPPING_METHOD_SET: Record<ShippingMethod, true> = {
  standard: true,
  express: true,
  pickup: true,
};

export const SHIPPING_METHODS = Object.keys(
  SHIPPING_METHOD_SET
) as ShippingMethod[];

export function isShippingMethod(value: string): value is ShippingMethod {
  return Object.hasOwn(SHIPPING_METHOD_SET, value);
}
```

Keep the record, the derived array and the guard in one file beside the union's type, so there is one place to edit when a member is added.
