---
title: No inline functions in JSX
impact: HIGH
tags: rendering, rerender
---

## Never use inline functions in JSX

This is a style rule: a named handler says what it does, and the JSX stays readable. It is not a performance fix where the React Compiler is on, since that memoises inline functions too. Biome's `noJsxPropsBind` enforces it.

Define the handler in the component's `.hooks.ts` file, and take it from the hook. Biome's `noJsxPropsBind` flags a function declared in the component body as well as an inline arrow, so a handler written beside the JSX fails lint too.

**Incorrect:**

```tsx
<QuantityField onChange={(event) => setQuantity(event.target.value)} />;
```

**Correct:**

```tsx
// QuantityField.hooks.ts
export function useQuantityChange(setQuantity: (quantity: string) => void) {
  return (event: ChangeEvent<HTMLInputElement>) => setQuantity(event.target.value);
}

// QuantityField.component.tsx
const handleQuantityChange = useQuantityChange(setQuantity);
<QuantityField onChange={handleQuantityChange} />;
```

This matters for analytics call sites too. A site that fires one event on one click uses a callback hook that returns the handler directly (`useTrackOrderDetailBack(target)`), so the JSX stays `onClick={handleBackClick}`.

When a handler needs a per-item argument, bind it in a small child component, through a hook that takes the item, rather than closing over the item inline.
