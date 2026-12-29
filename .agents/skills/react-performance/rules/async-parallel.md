---
title: Promise.all for independent operations
impact: CRITICAL
tags: waterfalls, async
---

## Use `Promise.all()` for independent operations

Two awaits in sequence cost the sum of their latencies. If neither depends on the other, that sum is pure waste, and against a slow upstream it is measured in seconds.

**Incorrect:**

```ts
const stock = await getStockLevel(query);
const shipping = await getShippingEstimate(query);
```

**Correct:**

```ts
const [stock, shipping] = await Promise.all([
  getStockLevel(query),
  getShippingEstimate(query),
]);
```

For a fan-out over several upstreams, apply a deadline to each one and return partial results rather than waiting out the slowest.

Where two reads are always requested together, merge them into one route instead of two the client fires side by side.

## Chain dependent reads inside each item

When every item needs a second read that depends on its first, chain the two inside the item's own promise. Two `Promise.all` passes make every second read wait for the slowest first read.

**Incorrect.** One slow order holds back every customer read.

```ts
const orders = await Promise.all(orderIds.map(getOrder));
const customers = await Promise.all(
  orders.map((order) => getCustomer(order.customerId))
);
```

**Correct:**

```ts
const loadCustomerOfOrder = async (orderId: OrderId) => {
  const order = await getOrder(orderId);

  return getCustomer(order.customerId);
};

const customers = await Promise.all(orderIds.map(loadCustomerOfOrder));
```
