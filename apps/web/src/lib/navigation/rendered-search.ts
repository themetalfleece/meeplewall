import { z } from "zod";

/** The search parameter the router adds to its requests, a hash of their headers. */
const RSC_PARAMETER = "_rsc";

/** What the router keeps on a history entry, of which only the search it rendered is read. */
const routerHistorySchema = z.object({
  __PRIVATE_NEXTJS_INTERNALS_TREE: z.object({ renderedSearch: z.string() }),
});

/** An address the router has taken up without rendering its search, and the search it did render. */
interface UnrenderedAddress {
  pathname: string;
  search: string;
  renderedSearch: string;
}

/**
 * Tells the search the router last rendered from the address's own. They part when a new sort,
 * filter or view is written to the history without a navigation: the router takes the address up,
 * and its page stays the one it rendered for the old search. A refresh, or Back
 * to that entry, then asks for the new address and expects an answer for the old search, so any
 * answer is a mismatch, after which the router asks again, and after two in a row it loads the page
 * in full. Asking for the search it
 * rendered (`requestUrl`) has the answer match. The page itself never reads the difference, since
 * the browser keeps the collection's state.
 */
export class RenderedSearch {
  #unrendered: UnrenderedAddress | null = null;

  /** Writes an address of the page to the history, without a navigation. */
  write({
    address,
    mode,
  }: {
    address: string;
    mode: "push" | "replace";
  }): void {
    // Noted first: the router may send a request for the address within the write itself.
    this.#note({
      address: new URL(address, window.location.href),
      renderedSearch: this.#current(),
    });
    if (mode === "push") {
      window.history.pushState(null, "", address);
    } else {
      window.history.replaceState(null, "", address);
    }
  }

  /** Takes up the history entry the page is on, as after Back or Forward. */
  readEntry(): void {
    const renderedSearch = historySearch();
    if (renderedSearch !== null) {
      this.#note({ address: new URL(window.location.href), renderedSearch });
    }
  }

  /** Forgets what was written: the router navigates, and renders the address it goes to. */
  forget(): void {
    this.#unrendered = null;
  }

  /** The address to send the router's request for `input` to: the one whose search it rendered. */
  requestUrl(input: string | URL): string | URL {
    // On Back and Forward the router's listener may run, and send this, before any of the page's.
    if (window.event?.type === "popstate") {
      this.readEntry();
    }
    const target = new URL(input, window.location.href);
    const cacheKey = target.searchParams.get(RSC_PARAMETER);
    target.searchParams.delete(RSC_PARAMETER);
    const unrendered = this.#unrendered;
    if (
      unrendered === null ||
      target.pathname !== unrendered.pathname ||
      !isSameSearch({ first: target.search, second: unrendered.search })
    ) {
      return input;
    }
    target.search = unrendered.renderedSearch;
    if (cacheKey !== null) {
      target.searchParams.set(RSC_PARAMETER, cacheKey);
    }

    return target;
  }

  /** The search the router rendered for the page as it stands, before a write. */
  #current(): string {
    const entrySearch = historySearch();
    if (entrySearch !== null) {
      return entrySearch;
    }
    if (this.#unrendered !== null) {
      return this.#unrendered.renderedSearch;
    }

    return window.location.search;
  }

  #note({
    address,
    renderedSearch,
  }: {
    address: URL;
    renderedSearch: string;
  }): void {
    this.#unrendered = {
      pathname: address.pathname,
      search: address.search,
      renderedSearch,
    };
  }
}

/** The search the router rendered for the history entry the page is on, or null where it has none. */
function historySearch(): string | null {
  const state = routerHistorySchema.safeParse(window.history.state);

  return state.success
    ? state.data.__PRIVATE_NEXTJS_INTERNALS_TREE.renderedSearch
    : null;
}

/** Whether two searches carry the same parameters, however each is encoded. */
function isSameSearch({
  first,
  second,
}: {
  first: string;
  second: string;
}): boolean {
  return (
    new URLSearchParams(first).toString() ===
    new URLSearchParams(second).toString()
  );
}
