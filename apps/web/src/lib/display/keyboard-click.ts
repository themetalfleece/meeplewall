/**
 * Whether a click came from Enter or Space, or from an assistive tool pressing the control, and not
 * from a pointer: a pointer's click counts its presses in `detail`, the others leave it 0. What
 * such a click asks for shows at once, with no motion on the way.
 */
export function isKeyboardClick({ detail }: { detail: number }): boolean {
  return detail === 0;
}
