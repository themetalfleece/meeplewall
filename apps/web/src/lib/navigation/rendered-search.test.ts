// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import { RenderedSearch } from "./rendered-search";

const COLLECTION = "/u/ann";

let rendered: RenderedSearch;

beforeEach(() => {
  rendered = new RenderedSearch();
  showEntry({ address: `${COLLECTION}?view=grid`, renderedSearch: "" });
});

/** Puts the page on a history entry of the router's, which rendered `renderedSearch` for it. */
function showEntry({
  address,
  renderedSearch,
}: {
  address: string;
  renderedSearch: string;
}) {
  window.history.replaceState(
    { __PRIVATE_NEXTJS_INTERNALS_TREE: { renderedSearch } },
    "",
    address
  );
}

function requestFor(address: string): string {
  const { pathname, search } = new URL(
    rendered.requestUrl(address),
    window.location.href
  );

  return `${pathname}${search}`;
}

describe("RenderedSearch", () => {
  it("asks for what the router rendered in place of an address written since, keeping its cache key", () => {
    showEntry({
      address: `${COLLECTION}?view=grid`,
      renderedSearch: "?view=grid",
    });
    rendered.write({ address: `${COLLECTION}?sort=year`, mode: "push" });

    expect(window.location.search).toBe("?sort=year");
    expect(requestFor(`${COLLECTION}?sort=year&_rsc=abc`)).toBe(
      `${COLLECTION}?view=grid&_rsc=abc`
    );
  });

  it("keeps to what the router rendered through several writes that leave no trace of it", () => {
    showEntry({ address: COLLECTION, renderedSearch: "?view=grid" });
    rendered.write({ address: `${COLLECTION}?sort=year`, mode: "replace" });
    // jsdom's own history, unlike the router's, drops the entry's state.
    rendered.write({ address: `${COLLECTION}?sort=rating`, mode: "replace" });

    expect(requestFor(`${COLLECTION}?sort=rating`)).toBe(
      `${COLLECTION}?view=grid`
    );
  });

  it("takes the address the page loaded at for what was rendered, before the router keeps any", () => {
    window.history.replaceState(null, "", `${COLLECTION}?sort=name`);
    rendered.write({ address: COLLECTION, mode: "replace" });

    expect(requestFor(COLLECTION)).toBe(`${COLLECTION}?sort=name`);
  });

  it("leaves any other address as it is, and every one once the router navigates", () => {
    rendered.write({ address: `${COLLECTION}?sort=year`, mode: "push" });

    expect(requestFor(`${COLLECTION}/g/13-catan?sort=year`)).toBe(
      `${COLLECTION}/g/13-catan?sort=year`
    );
    expect(requestFor(`${COLLECTION}?sort=rating`)).toBe(
      `${COLLECTION}?sort=rating`
    );

    rendered.forget();

    expect(requestFor(`${COLLECTION}?sort=year`)).toBe(
      `${COLLECTION}?sort=year`
    );
  });

  it("reads the entry Back returned to, also for a request sent before the page heard of it", () => {
    showEntry({ address: `${COLLECTION}?sort=year`, renderedSearch: "?q=a" });
    let requested = "";
    function sendAsRouter() {
      requested = requestFor(`${COLLECTION}?sort=year`);
    }
    window.addEventListener("popstate", sendAsRouter, { once: true });

    expect(requestFor(`${COLLECTION}?sort=year`)).toBe(
      `${COLLECTION}?sort=year`
    );
    window.dispatchEvent(new PopStateEvent("popstate"));

    expect(requested).toBe(`${COLLECTION}?q=a`);
  });
});
