const FIRST_RETRY_MILLISECONDS = 1_000;
const LONGEST_RETRY_MILLISECONDS = 30_000;

/** An open source of changes. */
export interface ChangeSource {
  close(): Promise<void>;
}

/** Opens a source of changes, resolving once it hears them. `onLost` runs once if it then fails. */
export type ListenForChanges<Change> = (options: {
  onChange: (change: Change) => void;
  onLost: (error: Error) => void;
}) => Promise<ChangeSource>;

/** Hears one change, or null when any number may have been missed. */
export type ChangeListener<Change> = (change: Change | null) => void;

/**
 * Shares one source of changes among every subscriber. The source is opened for the first
 * subscriber and then kept. When it cannot be opened or is lost, it is tried again with growing
 * waits, up to 30 seconds, and once it is back every subscriber hears null, since changes may have
 * gone unheard.
 */
export class ChangeHub<Change> {
  readonly #listen: ListenForChanges<Change>;
  readonly #onError: (error: unknown) => void;
  readonly #listeners = new Set<ChangeListener<Change>>();
  #source: ChangeSource | undefined;
  #isStarted = false;
  #isClosed = false;
  #retryMilliseconds = FIRST_RETRY_MILLISECONDS;
  #retry: ReturnType<typeof setTimeout> | undefined;

  constructor({
    listen,
    onError,
  }: {
    listen: ListenForChanges<Change>;
    /** Told each time the source fails to open or is lost. */
    onError: (error: unknown) => void;
  }) {
    this.#listen = listen;
    this.#onError = onError;
  }

  /** Calls `listener` for every change until the returned function is called. */
  subscribe(listener: ChangeListener<Change>): () => void {
    this.#listeners.add(listener);
    if (!this.#isStarted && !this.#isClosed) {
      this.#isStarted = true;
      this.#open().catch(this.#onError);
    }

    return () => {
      this.#listeners.delete(listener);
    };
  }

  /** Closes the source for good. */
  async close(): Promise<void> {
    this.#isClosed = true;
    clearTimeout(this.#retry);
    this.#listeners.clear();
    await this.#source?.close();
  }

  async #open(): Promise<void> {
    try {
      const source = await this.#listen({
        onChange: (change) => this.#tell(change),
        onLost: (error) => {
          this.#source = undefined;
          this.#tryAgain(error);
        },
      });
      if (this.#isClosed) {
        await source.close();
        return;
      }
      this.#source = source;
      this.#retryMilliseconds = FIRST_RETRY_MILLISECONDS;
      this.#tell(null);
    } catch (error) {
      this.#tryAgain(error);
    }
  }

  #tell(change: Change | null): void {
    for (const listener of this.#listeners) {
      listener(change);
    }
  }

  #tryAgain(error: unknown): void {
    if (this.#isClosed) {
      return;
    }
    this.#onError(error);
    this.#retry = setTimeout(() => {
      this.#open().catch(this.#onError);
    }, this.#retryMilliseconds);
    this.#retryMilliseconds = Math.min(
      this.#retryMilliseconds * 2,
      LONGEST_RETRY_MILLISECONDS
    );
  }
}
