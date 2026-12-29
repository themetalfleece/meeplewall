/**
 * Joins the open game's tags to the collection beside it, whose rail holds the filters: a
 * tag pressed on the game goes to the rail, and the ones the rail filters by come back at
 * once, before the address follows. The two are separate parts of the route, so neither can hand
 * the other a callback.
 */
export class TagPicks {
  #listener: ((tagId: number) => void) | null = null;
  #picked: readonly number[] | null = null;
  readonly #subscribers = new Set<() => void>();

  /** Tells `listener` of each press until the returned function is called. The latest one listens. */
  listen(listener: (tagId: number) => void): () => void {
    this.#listener = listener;

    return () => {
      if (this.#listener === listener) {
        this.#listener = null;
      }
    };
  }

  /** Has the collection take up a press on `tagId`. Without a collection on the page, nothing. */
  pick(tagId: number): void {
    this.#listener?.(tagId);
  }

  /** Says which tags the collection is filtered by now, or `null` once none is on the page. */
  publish(picked: readonly number[] | null): void {
    this.#picked = picked;
    for (const notify of this.#subscribers) {
      notify();
    }
  }

  /** The published tags, or `null` before a collection has said. */
  readonly getPicked = (): readonly number[] | null => this.#picked;

  /** Calls `notify` on each publish until the returned function is called. */
  readonly subscribe = (notify: () => void): (() => void) => {
    this.#subscribers.add(notify);

    return () => {
      this.#subscribers.delete(notify);
    };
  };
}
