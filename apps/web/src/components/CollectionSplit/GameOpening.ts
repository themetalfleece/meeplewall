import type { GameOpeningSource } from "./CollectionSplit.types";

/** Where the page was scrolled as a game was opened beside the collection alone. */
export interface LeftPlace {
  /** Where the visitor had the page, or null where only the game's entry says (`forgetLeftUnlessAt`). */
  scrollY: number | null;
  /** Where the opening's own scrolls have put it since; elsewhere, the visitor has scrolled. */
  openedAt: number;
}

/** The entry whose link the visitor followed in the view, and how far down the window it stood. */
export interface OpenedEntry {
  element: Element;
  top: number;
}

/** Longer than a browser takes over a smooth scroll, however far. */
const GLIDE_MS = 1000;

/**
 * How the game the collection's pane shows was reached, for one tab: recorded as a link is
 * followed or the history moves, and read once the game shows, to decide whether its entry
 * scrolls into view and whether focus moves to its title. A page loads as `load`. It also keeps
 * where a link followed in the view stood, for the view that narrows beside the game, and where
 * the visitor had the page as they left the collection alone, for when the game closes.
 */
export class GameOpening {
  #source: GameOpeningSource = "load";
  /** What had focus when the link was clicked, which a focus move may take it from. */
  #focused: Element | null = null;
  #isByKeyboard = false;
  #left: LeftPlace | null = null;
  #entry: OpenedEntry | null = null;
  #glideStartedAt: number | null = null;

  get source(): GameOpeningSource {
    return this.#source;
  }

  get focused(): Element | null {
    return this.#focused;
  }

  /** Whether a key followed the link, so the game shows at once, its box and sheet not moving. */
  get isByKeyboard(): boolean {
    return this.#isByKeyboard;
  }

  record({
    source,
    focused,
    isByKeyboard = false,
  }: {
    source: GameOpeningSource;
    focused: Element | null;
    isByKeyboard?: boolean;
  }): void {
    this.#source = source;
    this.#isByKeyboard = isByKeyboard;
    this.#focused = focused;
    this.#entry = null;
    this.#glideStartedAt = null;
  }

  /**
   * Notes where the entry `link` is in stands as the link is followed, before the view re-wraps.
   * The entry, not the link: a card's name moves within it as its box takes another size.
   */
  noteEntry(link: Element): void {
    const element = link.closest("[data-entry-id]") ?? link;
    this.#entry = { element, top: element.getBoundingClientRect().top };
  }

  /** What `noteEntry` noted, once, or null where no link in the view was followed. */
  takeEntry(): OpenedEntry | null {
    const entry = this.#entry;
    this.#entry = null;

    return entry;
  }

  /** Notes that the page is on a smooth scroll to the entry of a game previous or next opened. */
  noteGlide(): void {
    this.#glideStartedAt = performance.now();
  }

  /** Whether the scroll `noteGlide` noted may still be running, once. */
  takeGlide(): boolean {
    const startedAt = this.#glideStartedAt;
    this.#glideStartedAt = null;

    return startedAt !== null && performance.now() - startedAt < GLIDE_MS;
  }

  /** Notes where the visitor has the page as they open a game beside the collection alone. */
  noteLeft(scrollY: number): void {
    this.#left = { scrollY, openedAt: scrollY };
  }

  /**
   * Notes that opening a game scrolled the page, to keep its entry in place or to bring its pane
   * to the window's top. A page the visitor has scrolled since `noteLeft` stays noted as such.
   */
  noteScrolled({ from, to }: { from: number; to: number }): void {
    if (this.#left !== null && this.#left.openedAt === from) {
      this.#left = { scrollY: this.#left.scrollY, openedAt: to };
    }
  }

  /**
   * Forgets the noted scroll where the page, now at `scrollY`, has been scrolled since. The visitor
   * leaves the collection from there, and the view beside the pane is too narrow by then to say
   * where that is once it widens.
   */
  forgetLeftUnlessAt(scrollY: number): void {
    if (this.#left !== null && this.#left.openedAt !== scrollY) {
      this.#left = { scrollY: null, openedAt: scrollY };
    }
  }

  /**
   * What `noteLeft` noted, once, or null where the game was not opened from the collection alone,
   * as on a direct load or on Forward.
   */
  takeLeft(): LeftPlace | null {
    const left = this.#left;
    this.#left = null;

    return left;
  }
}
