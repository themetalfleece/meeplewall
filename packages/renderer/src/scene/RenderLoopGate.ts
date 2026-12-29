/** How long the box may sit still, with nothing moving it, before the loop stops drawing. */
export const REST_BEFORE_SLEEP_MS = 3_000;

/**
 * Decides whether the render loop runs. It draws only while the tab is visible
 * and the box is on screen, and stops once nothing has moved for
 * `REST_BEFORE_SLEEP_MS`. A wake (input, a resize, a texture) counts as movement.
 */
export class RenderLoopGate {
  #visible: boolean;
  #onScreen = true;
  #lastActiveAt = Number.NEGATIVE_INFINITY;

  constructor({ visible }: { visible: boolean }) {
    this.#visible = visible;
  }

  /** Whether the box can be seen at all: the tab is visible and the box is on screen. */
  get canDraw(): boolean {
    return this.#visible && this.#onScreen;
  }

  setVisible({ visible }: { visible: boolean }): void {
    this.#visible = visible;
  }

  setOnScreen({ onScreen }: { onScreen: boolean }): void {
    this.#onScreen = onScreen;
  }

  /** Something changed that needs drawing. Returns whether the loop should run now. */
  wake(now: number): boolean {
    this.#lastActiveAt = now;
    return this.canDraw;
  }

  /** Called after each drawn frame. Returns whether the loop should keep running. */
  afterFrame({ now, active }: { now: number; active: boolean }): boolean {
    if (active) this.#lastActiveAt = now;

    return this.canDraw && now - this.#lastActiveAt < REST_BEFORE_SLEEP_MS;
  }
}
