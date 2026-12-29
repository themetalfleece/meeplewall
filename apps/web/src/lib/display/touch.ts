/** The query whose answer says the main way to point is a finger. */
const TOUCH_QUERY = "(pointer: coarse)";

/**
 * Whether the visitor mostly touches the screen, where focus on a field brings a keyboard up over
 * half the window; false where the browser cannot say.
 */
export function isTouchFirst(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia(TOUCH_QUERY).matches
  );
}
