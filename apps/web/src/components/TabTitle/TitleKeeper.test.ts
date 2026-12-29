// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { TitleKeeper } from "./TitleKeeper";

let keeper: TitleKeeper;
let stop: () => void;
/** The titles told, in order. */
let told: string[];

function onTitle(title: string) {
  told.push(title);
}

beforeEach(() => {
  told = [];
  document.head.replaceChildren();
  addTitle("Ann’s collection");
  keeper = new TitleKeeper({ pathname: "/u/ann", onTitle });
  stop = keeper.watch();
});

afterEach(() => {
  stop();
});

/** Adds a page's own title to the head, as React does. */
function addTitle(text: string): HTMLTitleElement {
  const element = document.createElement("title");
  element.textContent = text;
  document.head.append(element);

  return element;
}

function pageTitles(): Element[] {
  return [...document.head.querySelectorAll("title")];
}

/** Lets the observer hear of what changed. */
async function settle() {
  await Promise.resolve();
}

describe("TitleKeeper", () => {
  it("keeps the last title from when the page's own goes until the next one comes, leaving that alone in the head", async () => {
    pageTitles()[0]?.remove();
    expect(document.title).toBe("");
    await settle();
    expect(document.title).toBe("Ann’s collection");

    const next = addTitle("CATAN");
    await settle();

    expect(document.title).toBe("CATAN");
    expect(pageTitles()).toEqual([next]);
  });

  it("goes back to the title the page at the address had, with no title of its own come yet", async () => {
    pageTitles()[0]?.remove();
    const game = addTitle("CATAN");
    keeper.moveTo("/u/ann/g/13-catan");
    await settle();

    game.remove();
    keeper.moveTo("/u/ann");
    await settle();

    expect(document.title).toBe("Ann’s collection");
  });

  it("tells a page's own title once it comes, and not the one kept meanwhile", async () => {
    pageTitles()[0]?.remove();
    keeper.moveTo("/u/ann/g/13-catan");
    await settle();
    expect(document.title).toBe("Ann’s collection");
    expect(told).toEqual([]);

    addTitle("CATAN");
    await settle();

    expect(told).toEqual(["CATAN"]);
  });

  it("tells no title for the first page, nor the last page's while it stays past the address's change", async () => {
    keeper.moveTo("/about");
    document.head.append(document.createElement("script"));
    await settle();
    expect(told).toEqual([]);

    pageTitles()[0]?.remove();
    addTitle("About");
    await settle();

    expect(told).toEqual(["About"]);
  });

  it("tells a page's title again as the visitor returns to it before the next page's came", async () => {
    keeper.moveTo("/about");
    pageTitles()[0]?.remove();
    await settle();

    addTitle("Ann’s collection");
    keeper.moveTo("/u/ann");
    await settle();

    expect(told).toEqual(["Ann’s collection"]);
  });

  it("tells the next page's title where the first page's never came", async () => {
    stop();
    document.head.replaceChildren();
    keeper = new TitleKeeper({ pathname: "/u/ann", onTitle });
    stop = keeper.watch();

    keeper.moveTo("/about");
    addTitle("About");
    await settle();

    expect(told).toEqual(["About"]);
  });

  it("tells the title of a page named as the one before it, once", async () => {
    keeper.moveTo("/u/bob");
    pageTitles()[0]?.remove();
    await settle();
    expect(told).toEqual([]);

    addTitle("Ann’s collection");
    await settle();
    document.head.append(document.createElement("script"));
    await settle();

    expect(told).toEqual(["Ann’s collection"]);
  });

  it("does not take the last page's title for the next one's while it stays past the address's change", async () => {
    keeper.moveTo("/about");
    document.head.append(document.createElement("script"));
    await settle();
    pageTitles()[0]?.remove();
    addTitle("Privacy");
    keeper.moveTo("/privacy");
    await settle();

    pageTitles()[0]?.remove();
    keeper.moveTo("/about");

    expect(document.title).toBe("Privacy");
  });

  it("keeps a first title that streams into the body after it starts to watch, with nothing in the head changing", async () => {
    stop();
    document.head.replaceChildren();
    keeper = new TitleKeeper({ pathname: "/u/ann", onTitle });
    stop = keeper.watch();
    const streamed = document.createElement("title");
    streamed.textContent = "Ann’s collection";
    document.body.append(streamed);
    await settle();

    streamed.remove();
    keeper.moveTo("/u/ann/g/13-catan");

    expect(document.title).toBe("Ann’s collection");
  });

  it("takes its own title away as it stops", async () => {
    pageTitles()[0]?.remove();
    await settle();

    stop();

    expect(pageTitles()).toEqual([]);
  });
});
