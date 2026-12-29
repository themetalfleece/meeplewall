import { KEPT_TITLE_ATTRIBUTE } from "./TabTitle.constants";

/**
 * Keeps a title in the browser's tab between two pages. The router takes the old page's `<title>`
 * away as the next page's skeleton shows, and brings the next one with that page's data, so until
 * then the tab would have none. Meanwhile this shows a `<title>` of its own: the one the page at
 * the address last had, or else the last one shown. It never touches the router's elements, and
 * takes its own away before the browser draws once the page has one.
 *
 * It says each new title to `onTitle` once it has come, for screen readers. The router's own
 * announcer cannot: it reads the page in the commit that changes it, before the title of a page
 * still loading, and then names the first heading there is, which may be that of the page left.
 */
export class TitleKeeper {
  /** The titles pages had, by pathname. */
  #titles = new Map<string, string>();
  #last: string | null = null;
  /** The page's own element the last title was read from. */
  #lastElement: Element | null = null;
  #pathname: string;
  /** Whether the page has changed since a title was last told. */
  #isAwaitingTitle = false;
  #onTitle: (title: string) => void;

  constructor({
    pathname,
    onTitle,
  }: {
    pathname: string;
    /** Told a page's own title as it comes, but not the first page's, which browsers say. */
    onTitle: (title: string) => void;
  }) {
    this.#pathname = pathname;
    this.#onTitle = onTitle;
  }

  /**
   * Follows the document's titles until the function it returns is called: in the whole document
   * until the first is read, since a page's title can stream into its body, then in the head,
   * where the router puts each later one.
   */
  watch(): () => void {
    this.#read();
    let isInHead = this.#last !== null;
    const observer = new MutationObserver(() => {
      this.#read();
      if (!isInHead && this.#last !== null) {
        isInHead = true;
        observer.disconnect();
        observer.observe(document.head, TITLE_CHANGES);
      }
    });
    observer.observe(isInHead ? document.head : document, TITLE_CHANGES);

    return () => {
      observer.disconnect();
      keptTitle()?.remove();
    };
  }

  /** Notes that the page at `pathname` now shows, in the commit that shows it. */
  moveTo(pathname: string): void {
    if (pathname === this.#pathname) {
      return;
    }
    this.#pathname = pathname;
    this.#isAwaitingTitle = true;
    this.#read();
  }

  #read(): void {
    const element = pageTitle();
    if (element === null) {
      this.#keep();
      return;
    }
    const title = element.textContent;
    keptTitle()?.remove();
    const isFirst = this.#last === null;
    const isNew = title !== this.#last;
    // The last page's own title may stay for a while after the address has changed. The next
    // page's comes in an element of its own, also where both pages have the same title, unless
    // Back returns before it came, to a page known by the title still there.
    const isOfNewPage =
      this.#isAwaitingTitle &&
      (element !== this.#lastElement ||
        this.#titles.get(this.#pathname) === title);
    this.#lastElement = element;
    if (isNew || isOfNewPage) {
      this.#last = title;
      this.#titles.set(this.#pathname, title);
    }
    if (isOfNewPage || (isNew && !isFirst)) {
      this.#isAwaitingTitle = false;
      this.#onTitle(title);
    }
  }

  #keep(): void {
    const title = this.#titles.get(this.#pathname) ?? this.#last;
    const shown = keptTitle();
    if (title === null || shown?.textContent === title) {
      return;
    }
    const element = shown ?? document.createElement("title");
    element.setAttribute(KEPT_TITLE_ATTRIBUTE, "");
    element.textContent = title;
    if (shown === null) {
      document.head.append(element);
    }
  }
}

const TITLE_CHANGES = {
  childList: true,
  subtree: true,
  characterData: true,
};

/** The page's own title element, or null while it has none with a text. */
function pageTitle(): HTMLTitleElement | null {
  for (const element of document.querySelectorAll("title")) {
    if (
      element instanceof HTMLTitleElement &&
      !element.hasAttribute(KEPT_TITLE_ATTRIBUTE) &&
      element.textContent !== ""
    ) {
      return element;
    }
  }

  return null;
}

function keptTitle(): Element | null {
  return document.head.querySelector(`title[${KEPT_TITLE_ATTRIBUTE}]`);
}
