---
title: Separate logical pieces with a blank line
tags: readability, formatting
---

## Separate logical pieces of a function body with a blank line

A hook or function that reads several sources, then derives, then returns, puts a blank line between those pieces. The reader then sees the shape of the body before reading it.

Put one around any multi-line call as well: a `useQuery`, a `useMemo`, a long object literal.

Inside a branchy callback, separate each guard clause from the next.

A body that is one short thought stays as one block.

**Incorrect:**

```ts
export function useShippingCost(order: Order | null) {
  const { data: rates } = useCarrierRates();
  const region = useDeliveryRegion();
  const estimate = useQuery({
    queryKey: ["shipping-cost", order?.id],
    queryFn: ({ signal }) => fetchShippingEstimate(order, { signal }),
    enabled: order !== null,
  });
  if (!order) return null;
  if (!rates) return null;
  return new ShippingCost({ estimate: estimate.data, rates, region });
}
```

**Correct:**

```ts
export function useShippingCost(order: Order | null) {
  const { data: rates } = useCarrierRates();
  const region = useDeliveryRegion();

  const estimate = useQuery({
    queryKey: ["shipping-cost", order?.id],
    queryFn: ({ signal }) => fetchShippingEstimate(order, { signal }),
    enabled: order !== null,
  });

  if (!order) return null;

  if (!rates) return null;

  return new ShippingCost({ estimate: estimate.data, rates, region });
}
```
