---
title: Pass a function for expensive initial state
impact: MEDIUM
tags: rerender, state
---

## Use lazy state initialization

`useState(expensiveCall())` runs `expensiveCall()` on **every** render and throws the result away after the first. Passing the function defers it to the first render only.

**Incorrect:**

```ts
const [index] = useState(buildProductIndex(catalogue, categories));
```

**Correct:**

```ts
const [index] = useState(() => buildProductIndex(catalogue, categories));
```

The same trap applies to reading `localStorage` or parsing a URL in an initialiser.
