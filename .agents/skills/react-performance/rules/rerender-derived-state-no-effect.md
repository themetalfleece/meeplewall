---
title: Derive during render, never in an effect
impact: MEDIUM
tags: rerender, effects
---

## Calculate derived state during rendering

State that can be computed from existing state or props is not state. Storing it in an effect costs an extra render and creates a window where the two disagree.

**Incorrect:**

```tsx
const [total, setTotal] = useState(0);

useEffect(() => {
  setTotal(items.reduce((sum, item) => sum + item.amount, 0));
}, [items]);
```

**Correct:**

```tsx
const total = items.reduce((sum, item) => sum + item.amount, 0);
```

With the React Compiler on (see the precedence section of the skill) you do not need to wrap that in `useMemo` unless the computation is genuinely expensive and you have measured it.
