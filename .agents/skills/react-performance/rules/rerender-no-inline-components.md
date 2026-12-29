---
title: Never define a component inside another component
impact: HIGH
tags: rerender, state, remount
---

## Never define a component inside another component

A component declared inside another one is a new component type on every render of the parent. React sees a different type, unmounts the old subtree and mounts a new one: its state resets, its effects rerun, a focused input loses its caret, and its DOM is rebuilt. The React Compiler does not fix this, because the problem is identity of the type and not of a value.

**Incorrect:**

```tsx
export function OrderList({ orders }: OrderListProps) {
  function Row({ order }: RowProps) {
    const [isOpen, setIsOpen] = useState(false);

    return <li>{order.reference}</li>;
  }

  return (
    <ul>
      {orders.map((order) => (
        <Row key={order.id} order={order} />
      ))}
    </ul>
  );
}
```

Every render of `OrderList` discards each row's `isOpen`.

**Correct:**

Declare the inner component at module level, as its own inner component file (`.agents/skills/component-structure/SKILL.md`), and pass what it needs as props.

A function that returns JSX and is called as a function, not rendered as an element, has no state of its own and is not affected. Prefer a component anyway once it grows.
