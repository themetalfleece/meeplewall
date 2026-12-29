import { type RefObject, useRef } from "react";

/**
 * The clear button's press: it runs `onClear`, then puts focus on the field, since the button
 * goes with the text it cleared.
 */
export function useClearButton(onClear: (() => void) | undefined): {
  boxRef: RefObject<HTMLDivElement | null>;
  handleClear: () => void;
} {
  const boxRef = useRef<HTMLDivElement>(null);

  function handleClear() {
    onClear?.();
    boxRef.current?.querySelector("input")?.focus();
  }

  return { boxRef, handleClear };
}
