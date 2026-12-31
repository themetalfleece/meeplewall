// @vitest-environment jsdom

import { Activity, act, createRef, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { userEvent } from "@testing-library/user-event";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  onTestFinished,
  vi,
} from "vitest";
import { HeldNavigationsContext } from "@/components/CollectionSplit/CollectionSplit.hooks";
import { SHEET_QUERY } from "@/components/GameSheet/GameSheet.constants";
import {
  noteNavigation,
  noteRoutedState,
} from "@/components/GameSheet/GameSheet.hooks";
import type { CollectionBox } from "@/lib/collection/collection-box";
import {
  type CollectionQuery,
  collectionQueryString,
  DEFAULT_COLLECTION_QUERY,
  parseCollectionQuery,
} from "@/lib/collection/collection-state";
import type {
  BaseGameCard,
  CollectionCard,
  ExpansionCard,
  ShelfTab,
} from "@/lib/collection/collections";
import { HeldNavigations } from "@/lib/navigation/held-navigations";
import { routes } from "@/lib/navigation/route-params";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

/**
 * What the router says: the query string the page was rendered at, which the browser's state
 * starts from, and the route's params, which name the game open beside the collection.
 */
const navigation = vi.hoisted(() => {
  const params: Record<string, string> = {};

  return { search: "", params, push: vi.fn(), replace: vi.fn() };
});

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(navigation.search),
  useParams: () => navigation.params,
  useRouter: () => ({ push: navigation.push, replace: navigation.replace }),
}));

/** How many times a column entry has been drawn, to show what a keystroke redraws. */
const cardRenders = vi.hoisted(() => ({ count: 0 }));

vi.mock(
  "@/components/CollectionViews/ColumnEntry.component",
  async (importOriginal) => {
    const original =
      await importOriginal<
        typeof import("@/components/CollectionViews/ColumnEntry.component")
      >();

    return {
      ColumnEntry: (props: Parameters<typeof original.ColumnEntry>[0]) => {
        cardRenders.count += 1;
        return original.ColumnEntry(props);
      },
    };
  }
);

const { CollectionBrowser } = await import("./CollectionBrowser.component");
const { CopyLink } = await import("./CopyLink.component");
const { TagDialog } = await import("./TagDialog.component");
const { useCollectionBrowser } = await import("./CollectionBrowser.hooks");
const { navigationsNoted } = await import(
  "@/components/GameSheet/GameSheet.hooks"
);
const { default: viewStyles } = await import(
  "@/components/CollectionViews/CollectionViews.module.css"
);
const { default: browserStyles } = await import(
  "./CollectionBrowser.module.css"
);
const { BoxViewStore } = await import(
  "@/components/GameBoxViewer/BoxViewStore"
);
const { GameOpening } = await import(
  "@/components/CollectionSplit/GameOpening"
);
const { TagPicks } = await import("@/components/CollectionSplit/TagPicks");
const { CancelOpeningContext, GameOpeningContext, TagPicksContext } =
  await import("@/components/CollectionSplit/CollectionSplit.hooks");
const { CollectionSplit } = await import(
  "@/components/CollectionSplit/CollectionSplit.component"
);
const { CollectionBoxViewStoreContext } = await import(
  "@/components/CollectionWall/CollectionWall.hooks"
);

const NO_FLAGS = {
  owned: false,
  preordered: false,
  wishlist: false,
  wantToBuy: false,
  wantToPlay: false,
  wantInTrade: false,
  forTrade: false,
  previouslyOwned: false,
};

/** A box no test reads: a family box with its title card. */
const BOX: CollectionBox = {
  front: { kind: "card" },
  model: {
    shape: { kind: "box" },
    size: { width: 265, height: 265, depth: 70 },
    coverAspect: undefined,
    sideColor: "#2a2a2e",
    edgeColor: "#1a1a1d",
  },
  frontWidthMm: 265,
  frontHeightMm: 265,
  spineWidthMm: 70,
  spineHeightMm: 265,
};

function card(overrides: Partial<BaseGameCard> = {}): BaseGameCard {
  return {
    bggId: 1,
    name: "Game",
    year: null,
    averageRating: null,
    userRating: null,
    weight: null,
    minPlayers: null,
    maxPlayers: null,
    bestPlayerCounts: null,
    tagIds: [],
    minPlayTime: null,
    maxPlayTime: null,
    flags: NO_FLAGS,
    baseGameIds: [],
    badges: [],
    isExpansion: false,
    box: BOX,
    ...overrides,
  };
}

function expansion(overrides: Partial<ExpansionCard> = {}): ExpansionCard {
  return {
    bggId: 1,
    name: "Game",
    year: null,
    averageRating: null,
    userRating: null,
    weight: null,
    minPlayers: null,
    maxPlayers: null,
    bestPlayerCounts: null,
    tagIds: [],
    minPlayTime: null,
    maxPlayTime: null,
    flags: NO_FLAGS,
    baseGameIds: [],
    badges: [],
    isExpansion: true,
    box: null,
    ...overrides,
  };
}

/**
 * Alice's collection: CATAN and Brass owned, Azul wishlisted, Dune previously owned with a
 * wishlisted expansion, and an owned CATAN expansion. CATAN's average is 9, but Alice rated it 6.
 */
const ITEMS: CollectionCard[] = [
  card({
    bggId: 13,
    name: "CATAN",
    year: 1995,
    averageRating: 9,
    userRating: 6,
    weight: 2.3,
    minPlayers: 3,
    maxPlayers: 4,
    bestPlayerCounts: [4],
    tagIds: [2072],
    maxPlayTime: 90,
    flags: { ...NO_FLAGS, owned: true },
  }),
  card({
    bggId: 2,
    name: "Azul",
    year: 2017,
    averageRating: 7.8,
    weight: 1.8,
    minPlayers: 2,
    maxPlayers: 4,
    flags: { ...NO_FLAGS, wishlist: true },
  }),
  card({
    bggId: 3,
    name: "Brass",
    year: 2018,
    averageRating: 8.6,
    weight: 3.9,
    minPlayers: 2,
    maxPlayers: 2,
    bestPlayerCounts: [2],
    tagIds: [2072, 2023],
    maxPlayTime: 150,
    flags: { ...NO_FLAGS, owned: true },
  }),
  card({
    bggId: 40,
    name: "Dune",
    year: 2019,
    minPlayers: 1,
    maxPlayers: 6,
    flags: { ...NO_FLAGS, previouslyOwned: true },
  }),
  expansion({
    bggId: 926,
    name: "Catan: Seafarers",
    baseGameIds: [13],
    flags: { ...NO_FLAGS, owned: true },
  }),
  expansion({
    bggId: 41,
    name: "Dune: Immortality",
    baseGameIds: [40],
    flags: { ...NO_FLAGS, wishlist: true },
  }),
];

const TAGS = [
  { id: 2072, name: "Dice Rolling" },
  { id: 2023, name: "Cooperative Game" },
];

const SHELVES: ShelfTab[] = [
  { shelf: "owned", label: "Owned", count: 2 },
  { shelf: "preordered", label: "Pre-ordered", count: 0 },
  { shelf: "wishlist", label: "Wishlist", count: 1 },
  { shelf: "wantToBuy", label: "Want to buy", count: 0 },
  { shelf: "wantToPlay", label: "Want to play", count: 0 },
  { shelf: "wantInTrade", label: "Want in trade", count: 0 },
  { shelf: "forTrade", label: "For trade", count: 0 },
  { shelf: "previouslyOwned", label: "Previously owned", count: 1 },
];

let container: HTMLDivElement;
let root: Root;
/** How the open game was reached, fresh for each test. */
let opening: InstanceType<typeof GameOpening>;

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has no modal: the page closes one left open as it goes.
  HTMLDialogElement.prototype.close ??= function close(
    this: HTMLDialogElement
  ) {
    this.removeAttribute("open");
  };
});

beforeEach(() => {
  // jsdom has none.
  Element.prototype.scrollIntoView = () => undefined;
  navigation.search = "";
  navigation.params = {};
  navigation.push.mockReset();
  navigation.replace.mockReset();
  opening = new GameOpening();
  window.history.replaceState(null, "", "/u/Alice");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  window.localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.useRealTimers();
});

function query(overrides: Partial<CollectionQuery> = {}): CollectionQuery {
  return { ...DEFAULT_COLLECTION_QUERY, ...overrides };
}

function browser({
  initialQuery = query(),
  items = ITEMS,
  picks = new TagPicks(),
}: {
  initialQuery?: CollectionQuery;
  items?: CollectionCard[] | null;
  picks?: InstanceType<typeof TagPicks>;
} = {}) {
  // The router reads the state the page was rendered in from its address.
  navigation.search = collectionQueryString(initialQuery);
  // A device check with no verdict keeps the views flat with no switch, as before any check;
  // the 3D switch and the wall have their own suite.
  return (
    <CollectionBoxViewStoreContext value={UNCHECKED_STORE}>
      <GameOpeningContext value={opening}>
        <TagPicksContext value={picks}>
          <CollectionBrowser
            username="Alice"
            shelves={SHELVES}
            items={items}
            tags={TAGS}
          >
            <p>Updated just now</p>
          </CollectionBrowser>
        </TagPicksContext>
      </GameOpeningContext>
    </CollectionBoxViewStoreContext>
  );
}

const UNCHECKED_STORE = new BoxViewStore({
  storage: () => null,
  inspectDevice: () => null,
});

/** Renders the browser at `address`, or the address of its query, spying on the history entries it writes from then on. */
function renderBrowser(
  options: {
    initialQuery?: CollectionQuery;
    items?: CollectionCard[] | null;
    address?: string;
    picks?: InstanceType<typeof TagPicks>;
  } = {}
) {
  // The page is served the state its address names, so the address follows the query by default.
  const address =
    options.address ??
    routes.collectionState({
      username: "Alice",
      query: options.initialQuery ?? query(),
    });
  window.history.replaceState(null, "", address);
  const pushState = vi.spyOn(window.history, "pushState");
  const replaceState = vi.spyOn(window.history, "replaceState");
  act(() => {
    root.render(browser(options));
  });

  return { pushState, replaceState };
}

/** The BGG ids of the games shown, in their order, read from each game's own link. */
function shownIds(): number[] {
  const games = container.querySelector('ul[aria-label="Games"]');

  return [...(games?.children ?? [])]
    .map((entry) => entry.querySelector('a[href*="/g/"]'))
    .map((link) => /\/g\/(\d+)/.exec(link?.getAttribute("href") ?? "")?.[1])
    .map(Number);
}

/** The form control a visible label names, as a person finds it. */
function labelled(name: string): HTMLElement {
  const label = [...container.querySelectorAll("label")].find((candidate) =>
    candidate.textContent?.startsWith(name)
  );
  const control = label === undefined ? null : label.control;
  if (control === null) {
    throw new Error(`No control is labelled ${name}`);
  }

  return control;
}

function inputLabelled(name: string): HTMLInputElement {
  const control = labelled(name);
  if (!(control instanceof HTMLInputElement)) {
    throw new Error(`${name} labels no input`);
  }

  return control;
}

function selectLabelled(name: string): HTMLSelectElement {
  const control = labelled(name);
  if (!(control instanceof HTMLSelectElement)) {
    throw new Error(`${name} labels no select`);
  }

  return control;
}

/** The choice named `choice` in the group with this legend. */
function radio({
  group,
  choice,
}: {
  group: string;
  choice: string;
}): HTMLInputElement {
  const found = radiosOf(group).find(
    (candidate) => candidate.labels?.[0]?.textContent === choice
  );
  if (found === undefined) {
    throw new Error(`${group} offers no ${choice}`);
  }

  return found;
}

function radiosOf(group: string): HTMLInputElement[] {
  const fieldset = [...container.querySelectorAll("fieldset")].find(
    (candidate) => candidate.querySelector("legend")?.textContent === group
  );

  return [
    ...(fieldset?.querySelectorAll<HTMLInputElement>('input[type="radio"]') ??
      []),
  ];
}

function pick(options: { group: string; choice: string }): void {
  act(() => radio(options).click());
}

/** Lets a pick rest, after which its address is written. */
function rest(): void {
  act(() => {
    vi.advanceTimersByTime(500);
  });
}

function slider(name: string): HTMLInputElement {
  const thumb = [
    ...container.querySelectorAll<HTMLInputElement>('input[type="range"]'),
  ].find((candidate) => candidate.getAttribute("aria-label") === name);
  if (thumb === undefined) {
    throw new Error(`No slider is named ${name}`);
  }

  return thumb;
}

function button(name: string): HTMLElement {
  const found = [...container.querySelectorAll<HTMLElement>("button, a")].find(
    (candidate) => candidate.textContent === name
  );
  if (found === undefined) {
    throw new Error(`No button is named ${name}`);
  }

  return found;
}

/** The count the page announces, apart from the 3D switch's line and the tag dialog's. */
function liveText(): string {
  return (
    [...container.querySelectorAll(`p.${browserStyles.liveRegion}`)].find(
      (region) => region.closest("dialog") === null
    )?.textContent ?? ""
  );
}

/** Sets a field's value as typing or picking does, through the native setter React watches. */
function enter({
  control,
  value,
  event,
}: {
  control: HTMLInputElement | HTMLSelectElement;
  value: string;
  event: "input" | "change";
}) {
  const prototype =
    control instanceof HTMLSelectElement
      ? HTMLSelectElement.prototype
      : HTMLInputElement.prototype;
  const setter = Object.getOwnPropertyDescriptor(prototype, "value")?.set;
  act(() => {
    control.focus();
    setter?.call(control, value);
    control.dispatchEvent(new Event(event, { bubbles: true }));
  });
}

describe("CollectionBrowser's shelves", () => {
  it("lists the shelves that hold games with their counts, the chosen ones checked", () => {
    renderBrowser({ initialQuery: query({ shelves: ["owned", "wishlist"] }) });

    const boxes = [
      ...container.querySelectorAll<HTMLInputElement>(
        'input[id^="rail-shelf-"]'
      ),
    ];
    expect(boxes.map((box) => box.getAttribute("aria-label"))).toEqual([
      "Owned, 2 games",
      "Wishlist, 1 game",
      "Previously owned, 1 game",
    ]);
    expect(boxes.filter((box) => box.checked).map((box) => box.id)).toEqual([
      "rail-shelf-owned",
      "rail-shelf-wishlist",
    ]);
    expect(container.querySelector("legend")?.textContent).toBe("Shelves");
  });

  it("names each shelf's check with its count as one string, so it reads with no stray space", () => {
    renderBrowser();

    expect(inputLabelled("Owned").getAttribute("aria-label")).toBe(
      "Owned, 2 games"
    );
    expect(inputLabelled("Owned").labels?.[0]?.textContent).toBe("Owned2");
  });

  it("lists the chosen shelf alone, with no count, while a first sync has stored nothing", () => {
    renderBrowser({ items: null });

    expect(
      [
        ...container.querySelectorAll<HTMLInputElement>(
          'input[id^="rail-shelf-"]'
        ),
      ].map((box) => box.labels?.[0]?.textContent)
    ).toEqual(["Owned"]);
  });

  it("shows the games of a checked shelf at once, adds a history entry and announces the count, keeping focus", () => {
    const { pushState, replaceState } = renderBrowser();
    const wishlist = inputLabelled("Wishlist");
    expect(shownIds()).toEqual([3, 13]);

    act(() => {
      wishlist.focus();
      wishlist.click();
    });

    expect(shownIds()).toEqual([2, 3, 13, 40]);
    expect(pushState).toHaveBeenCalledOnce();
    expect(pushState).toHaveBeenCalledWith(
      null,
      "",
      "/u/Alice?shelf=owned&shelf=wishlist"
    );
    expect(replaceState).not.toHaveBeenCalled();
    expect(liveText()).toBe("4 games");
    expect(container.querySelector("header")?.textContent).toContain("4 games");
    expect(document.activeElement).toBe(wishlist);
  });

  it("removes an unchecked shelf while another stays chosen", () => {
    const { pushState } = renderBrowser({
      initialQuery: query({ shelves: ["owned", "wishlist"] }),
    });

    act(() => {
      inputLabelled("Owned").click();
    });

    expect(shownIds()).toEqual([2, 40]);
    expect(pushState).toHaveBeenCalledWith(null, "", "/u/Alice?shelf=wishlist");
  });

  it("shows every game, and says so, once the last shelf is unchecked", () => {
    const { pushState } = renderBrowser();
    const owned = inputLabelled("Owned");

    act(() => {
      owned.focus();
      owned.click();
    });

    expect(owned.checked).toBe(false);
    expect(shownIds()).toEqual([2, 3, 13, 40]);
    expect(pushState).toHaveBeenCalledWith(null, "", "/u/Alice?shelf=all");
    expect(liveText()).toBe("4 games");
    expect(document.activeElement).toBe(owned);
    const hintId =
      owned.closest("fieldset")?.getAttribute("aria-describedby") ?? "";
    expect(container.querySelector(`#${hintId}`)?.textContent).toBe(
      "With none ticked, every game shows."
    );
  });
});

describe("CollectionBrowser's search", () => {
  it("is a labelled search field", () => {
    renderBrowser();

    const search = inputLabelled("Search names and tags");
    expect(search.type).toBe("search");
  });

  it("is followed by a submit button, where Android's browser stops looking for a next field", () => {
    renderBrowser();
    const controls = [
      ...document.querySelectorAll<HTMLElement>("input, button, a[href]"),
    ];

    const next =
      controls[controls.indexOf(inputLabelled("Search names and tags")) + 1];

    expect(next?.getAttribute("aria-haspopup")).toBe("dialog");
    expect(next?.getAttribute("type")).toBe("submit");
    expect(next?.closest("form")).toBeNull();
  });

  it("narrows the games as the visitor types, writing the address and announcing once typing pauses", () => {
    vi.useFakeTimers();
    const { pushState, replaceState } = renderBrowser();
    const search = inputLabelled("Search names and tags");

    enter({ control: search, value: "c", event: "input" });
    act(() => {
      vi.advanceTimersByTime(300);
    });
    enter({ control: search, value: "ca", event: "input" });

    expect(shownIds()).toEqual([13]);
    act(() => {
      vi.advanceTimersByTime(499);
    });
    expect(replaceState).not.toHaveBeenCalled();
    expect(liveText()).toBe("");

    act(() => {
      vi.advanceTimersByTime(1);
    });

    expect(replaceState).toHaveBeenCalledOnce();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/u/Alice?q=ca");
    expect(pushState).not.toHaveBeenCalled();
    expect(liveText()).toBe("1 game");
    expect(document.activeElement).toBe(search);
  });

  it("writes a held search at once on Enter, leaving the sort and its direction as they were", async () => {
    vi.useFakeTimers();
    const { pushState, replaceState } = renderBrowser();
    const search = inputLabelled("Search names and tags");
    const user = userEvent.setup({ delay: null });

    await act(async () => {
      await user.type(search, "a{Enter}");
    });

    expect(directionButton().getAttribute("aria-label")).toBe(
      "Sort direction: Ascending"
    );
    expect(shownIds()).toEqual([3, 13]);
    expect(replaceState).toHaveBeenCalledOnce();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/u/Alice?q=a");
    expect(pushState).not.toHaveBeenCalled();
    expect(liveText()).toBe("2 games");
    expect(document.activeElement).toBe(search);
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(replaceState).toHaveBeenCalledOnce();
  });

  it("writes a held search before a game's link is followed, so Back returns to it", () => {
    vi.useFakeTimers();
    const { replaceState } = renderBrowser();
    enter({
      control: inputLabelled("Search names and tags"),
      value: "ca",
      event: "input",
    });
    const link = container.querySelector<HTMLAnchorElement>('a[href*="/g/13"]');
    function stayOnPage(event: Event) {
      event.preventDefault();
    }
    document.addEventListener("click", stayOnPage);

    act(() => {
      link?.click();
    });
    document.removeEventListener("click", stayOnPage);

    expect(replaceState).toHaveBeenCalledOnce();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/u/Alice?q=ca");
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(replaceState).toHaveBeenCalledOnce();
  });

  it("redraws no card when only the count's announcement changes", () => {
    vi.useFakeTimers();
    renderBrowser();
    enter({
      control: inputLabelled("Search names and tags"),
      value: "ca",
      event: "input",
    });
    const drawnBefore = cardRenders.count;

    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(liveText()).toBe("1 game");
    expect(cardRenders.count).toBe(drawnBefore);
  });
});

describe("CollectionBrowser's filters by play", () => {
  it("keeps the games best with the picked count apart from those that only allow it", () => {
    vi.useFakeTimers();
    const { pushState } = renderBrowser({
      initialQuery: query({ shelves: [] }),
    });

    pick({ group: "Players", choice: "2" });
    expect(shownIds()).toEqual([2, 3, 40]);

    pick({ group: "Optimal players", choice: "2" });

    expect(shownIds()).toEqual([3]);
    rest();
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/u/Alice?shelf=all&players=2&optimal=2"
    );
  });

  it("keeps the games of the picked play time", () => {
    const { pushState } = renderBrowser();

    enter({
      control: selectLabelled("Play time"),
      value: "60-120",
      event: "change",
    });

    expect(shownIds()).toEqual([13]);
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/u/Alice?playtime=60-120"
    );
  });
});

describe("CollectionBrowser's link to BoardGameGeek", () => {
  it("leads from beside the title to the same collection on BGG", () => {
    renderBrowser();

    const link = container.querySelector("header a");
    expect(link?.textContent).toBe("View on BoardGameGeek");
    expect(link?.getAttribute("href")).toBe(
      "https://boardgamegeek.com/collection/user/Alice"
    );
  });
});

describe("CollectionBrowser's copy link", () => {
  function copyButton(): HTMLButtonElement {
    const found = container.querySelector<HTMLButtonElement>("header button");
    if (found === null) {
      throw new Error("The copy button is not shown");
    }

    return found;
  }

  function shownLabel(): string | null | undefined {
    return copyButton().querySelector('[data-shown="true"]')?.textContent;
  }

  it("copies the collection's plain address whatever is picked, and says so for a moment", async () => {
    vi.useFakeTimers();
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal("navigator", { clipboard: { writeText } });
    renderBrowser({ address: "/u/Alice?tag=2072" });
    pick({ group: "Players", choice: "3" });

    await act(async () => copyButton().click());

    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/u/Alice`);
    expect(shownLabel()).toBe("Copied");
    expect(container.textContent).toContain("Link copied");
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(shownLabel()).toBe("Copy link");
    expect(container.textContent).not.toContain("Link copied");
  });

  it("says Copy link again on a page the router kept hidden and shows once more", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("navigator", {
      clipboard: { writeText: () => Promise.resolve() },
    });
    function renderPage(mode: "visible" | "hidden") {
      act(() => {
        root.render(
          <Activity mode={mode}>
            <CopyLink path="/u/Alice" />
          </Activity>
        );
      });
    }
    renderPage("visible");
    await act(async () => container.querySelector("button")?.click());
    expect(container.textContent).toContain("Link copied");

    renderPage("hidden");
    renderPage("visible");

    expect(container.textContent).not.toContain("Link copied");
  });

  it("shows the link to copy by hand where the browser refuses", async () => {
    vi.stubGlobal("navigator", {});
    const prompt = vi.fn();
    vi.stubGlobal("prompt", prompt);
    renderBrowser({ address: "/u/Alice?tag=2072" });

    await act(async () => copyButton().click());

    expect(prompt).toHaveBeenCalledWith(
      "Copy this link:",
      `${window.location.origin}/u/Alice`
    );
    expect(shownLabel()).toBe("Copy link");
  });
});

describe("CollectionBrowser's filter by tag", () => {
  it("lists the shown games' tags with their counts, and keeps the games with every picked one", () => {
    const { pushState } = renderBrowser();
    const dice = tagCheck("Dice Rolling, 2 games");
    const cooperative = tagCheck("Cooperative Game, 1 game");

    act(() => {
      dice.click();
    });
    expect(shownIds()).toEqual([3, 13]);

    act(() => {
      cooperative.click();
    });

    expect(shownIds()).toEqual([3]);
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/u/Alice?tag=2023&tag=2072"
    );
    // The counts stay those of the shelves, so a pick never empties the list.
    expect(tagCheck("Dice Rolling, 2 games")).toBe(dice);
  });

  it("narrows its list by name, keeping a picked tag in it, and announces how many it lists", () => {
    vi.useFakeTimers();
    renderBrowser({ initialQuery: query({ tags: [2072] }) });

    enter({
      control: inputLabelled("Find a tag"),
      value: "co-op",
      event: "input",
    });
    expect(
      [
        ...container.querySelectorAll(
          'input[id^="rail-tag-"][type="checkbox"]'
        ),
      ].map((box) => box.getAttribute("aria-label"))
    ).toEqual(["Cooperative Game, 1 game", "Dice Rolling, 2 games"]);

    enter({
      control: inputLabelled("Find a tag"),
      value: "dice",
      event: "input",
    });
    expect(
      container.querySelectorAll('input[id^="rail-tag-"][type="checkbox"]')
    ).toHaveLength(1);
    expect(container.textContent).not.toContain("1 tag");
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(container.textContent).toContain("1 tag");
    // Finding a tag only narrows the list: the games stay.
    expect(shownIds()).toEqual([3, 13]);
  });

  it("moves focus to its field when an unpicked tag leaves the list, and leaves it on one that stays", () => {
    renderBrowser({ initialQuery: query({ tags: [2072] }) });
    openTagDialog();
    const field = inputLabelled("Find a tag");
    enter({ control: field, value: "co-op", event: "input" });
    const dice = tagCheck("Dice Rolling, 2 games");

    act(() => {
      dice.focus();
      dice.click();
    });

    expect(dice.isConnected).toBe(false);
    expect(document.activeElement).toBe(field);

    const cooperative = tagCheck("Cooperative Game, 1 game");
    for (const isPicked of [true, false]) {
      act(() => {
        cooperative.focus();
        cooperative.click();
      });
      expect(inputLabelled("Cooperative Game").checked).toBe(isPicked);
      expect(document.activeElement).toBe(cooperative);
    }
  });

  it("moves focus to its field when a picked tag no shown game has is unpicked", () => {
    renderBrowser({
      initialQuery: query({ shelves: ["previouslyOwned"], tags: [2072] }),
    });
    openTagDialog();
    const dice = tagCheck("Dice Rolling, 0 games");

    act(() => {
      dice.focus();
      dice.click();
    });

    expect(document.activeElement).toBe(inputLabelled("Find a tag"));
  });

  it("shows the picked tags as tags, each with a button that takes it out and leaves focus on the opener", () => {
    const { pushState } = renderBrowser({
      initialQuery: query({ tags: [2023, 2072] }),
      address: "/u/Alice?tag=2023&tag=2072",
    });
    const removers = () =>
      [...container.querySelectorAll('button[aria-label^="Remove "]')].map(
        (remover) => remover.getAttribute("aria-label")
      );
    expect(removers()).toEqual([
      "Remove Cooperative Game",
      "Remove Dice Rolling",
    ]);

    act(() => {
      container
        .querySelector<HTMLElement>('[aria-label="Remove Cooperative Game"]')
        ?.click();
    });

    expect(removers()).toEqual(["Remove Dice Rolling"]);
    expect(shownIds()).toEqual([3, 13]);
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/u/Alice?tag=2072");
    expect(document.activeElement).toBe(button("Select tags"));
  });

  it("opens its list in a modal dialog, which says what a pick leaves and forgets its search as it closes", () => {
    renderBrowser();
    const dialog = container.querySelector("dialog");
    if (dialog === null) {
      throw new Error("No dialog");
    }
    // jsdom opens no modal of its own.
    dialog.showModal = vi.fn(() => dialog.setAttribute("open", ""));
    dialog.close = vi.fn(() => {
      dialog.removeAttribute("open");
      dialog.dispatchEvent(new Event("close"));
    });

    act(() => {
      button("Select tags").click();
    });
    expect(dialog.showModal).toHaveBeenCalledOnce();
    enter({
      control: inputLabelled("Find a tag"),
      value: "co-op",
      event: "input",
    });
    act(() => {
      tagCheck("Cooperative Game, 1 game").click();
    });
    expect(dialog.textContent).toContain("1 selected, 1 game");

    act(() => {
      button("Done").click();
    });

    expect(dialog.open).toBe(false);
    expect(inputLabelled("Find a tag").value).toBe("");
    expect(shownIds()).toEqual([3]);
  });

  it("closes its dialog from the X in its corner too", () => {
    renderBrowser();
    const dialog = container.querySelector("dialog");
    if (dialog === null) {
      throw new Error("No dialog");
    }
    dialog.setAttribute("open", "");
    dialog.close = vi.fn();

    act(() => {
      dialog.querySelector<HTMLButtonElement>("[aria-label=Close]")?.click();
    });

    expect(dialog.close).toHaveBeenCalledOnce();
  });

  it.each([
    { on: "a touch screen", isCoarse: true, first: "H2" },
    { on: "any other", isCoarse: false, first: "INPUT" },
  ])(
    "gives the dialog's first focus to its $first on $on, so a phone's keyboard never covers the list",
    ({ isCoarse, first }) => {
      renderBrowser({
        initialQuery: query({ shelves: ["previouslyOwned"], tags: [2072] }),
      });
      vi.stubGlobal("matchMedia", (media: string) => ({
        matches: isCoarse && media === "(pointer: coarse)",
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }));
      const dialog = container.querySelector("dialog");
      if (dialog === null) {
        throw new Error("No dialog");
      }
      // jsdom opens no modal of its own.
      dialog.showModal = vi.fn(() => dialog.setAttribute("open", ""));
      try {
        act(() => {
          button("Select tags").click();
        });
        const autofocused = container.querySelector("dialog [autofocus]");
        expect(autofocused?.tagName).toBe(first);

        // The unpicked tag leaves the list, and its focus moves the same way.
        act(() => {
          tagCheck("Dice Rolling, 0 games").click();
        });
        expect(document.activeElement).toBe(
          isCoarse ? autofocused : inputLabelled("Find a tag")
        );
      } finally {
        vi.unstubAllGlobals();
      }
    }
  );

  it("closes its dialog as the router hides the page, so the next page is not left behind a modal", () => {
    const dialogRef = createRef<HTMLDialogElement>();
    function renderPage(mode: "visible" | "hidden") {
      act(() => {
        root.render(
          <Activity mode={mode}>
            <TagDialog
              dialogRef={dialogRef}
              tags={[]}
              picked={[]}
              gameCount={0}
              onToggle={vi.fn()}
              onClose={vi.fn()}
              onClosed={vi.fn()}
            />
          </Activity>
        );
      });
    }
    renderPage("visible");
    const dialog = container.querySelector("dialog");
    if (dialog === null) {
      throw new Error("No dialog");
    }
    dialog.setAttribute("open", "");

    renderPage("hidden");

    expect(dialog.open).toBe(false);
  });

  it("filters by the tag pressed on the open game alone, and takes it off on a second press", () => {
    const picks = new TagPicks();
    const { pushState } = renderBrowser({
      initialQuery: query({ players: 3, tags: [2023] }),
      address: "/u/Alice?players=3&tag=2023",
      picks,
    });

    act(() => picks.pick(2072));

    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/u/Alice?players=3&tag=2072"
    );
    expect(shownIds()).toEqual([13]);
    expect(picks.getPicked()).toEqual([2072]);

    act(() => picks.pick(2072));

    expect(pushState).toHaveBeenLastCalledWith(null, "", "/u/Alice?players=3");
  });

  it("shows every game again once the search is cleared by its button", () => {
    const { pushState } = renderBrowser({
      initialQuery: query({ search: "catan" }),
    });
    const before = shownIds().length;

    act(() => {
      container
        .querySelector<HTMLElement>('[aria-label="Clear search"]')
        ?.click();
    });

    expect(shownIds().length).toBeGreaterThan(before);
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/u/Alice");
    expect(document.activeElement).toBe(inputLabelled("Search names and tags"));
  });

  it("finds games by a tag typed in the search", () => {
    renderBrowser();

    enter({
      control: inputLabelled("Search names and tags"),
      value: "co-op",
      event: "input",
    });

    expect(shownIds()).toEqual([3]);
  });
});

describe("CollectionBrowser's sort", () => {
  it("points the direction's arrow up for ascending and down for descending", () => {
    renderBrowser({ initialQuery: query({ shelves: ["owned"] }) });
    const iconOf = () =>
      directionButton().querySelector("svg")?.getAttribute("class") ?? "";
    expect(iconOf()).toContain("lucide-arrow-up-wide-narrow");

    act(() => directionButton().click());

    expect(iconOf()).toContain("lucide-arrow-down-wide-narrow");
  });

  it("reorders by the picked sort in its own direction, and turns the order with the toggle", () => {
    const { pushState } = renderBrowser({
      initialQuery: query({ shelves: ["owned", "wishlist"] }),
    });
    const sort = selectLabelled("Sort by");
    const descending = directionButton();
    expect(shownIds()).toEqual([2, 3, 13, 40]);
    expect(descending.getAttribute("aria-label")).toBe(
      "Sort direction: Ascending"
    );

    enter({ control: sort, value: "weight", event: "change" });

    expect(shownIds()).toEqual([3, 13, 2, 40]);
    expect(descending.getAttribute("aria-label")).toBe(
      "Sort direction: Descending"
    );
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/u/Alice?shelf=owned&shelf=wishlist&sort=weight"
    );
    expect(document.activeElement).toBe(sort);

    act(() => {
      descending.focus();
      descending.click();
    });

    expect(shownIds()).toEqual([2, 13, 3, 40]);
    expect(descending.getAttribute("aria-label")).toBe(
      "Sort direction: Ascending"
    );
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/u/Alice?shelf=owned&shelf=wishlist&sort=weight&dir=asc"
    );
    expect(liveText()).toBe("4 games");
    expect(document.activeElement).toBe(descending);
  });

  it("lists the six sorts", () => {
    renderBrowser();

    expect(
      [...selectLabelled("Sort by").options].map((option) => option.textContent)
    ).toEqual([
      "Name",
      "Year",
      "BGG rating",
      "Owner's rating",
      "Weight",
      "Play time",
    ]);
  });
});

describe("CollectionBrowser's players filter", () => {
  it("keeps only the games for the picked count", () => {
    vi.useFakeTimers();
    const { pushState } = renderBrowser({
      initialQuery: query({ shelves: ["owned", "wishlist"] }),
    });

    pick({ group: "Players", choice: "3" });

    expect(shownIds()).toEqual([2, 13, 40]);
    rest();
    expect(pushState).toHaveBeenLastCalledWith(
      null,
      "",
      "/u/Alice?shelf=owned&shelf=wishlist&players=3"
    );
    expect(liveText()).toBe("3 games");

    pick({ group: "Players", choice: "Any" });

    expect(shownIds()).toEqual([2, 3, 13, 40]);
  });

  it("adds one history entry for the choices the arrow keys pass on their way", () => {
    vi.useFakeTimers();
    const { pushState } = renderBrowser();

    for (const choice of ["1", "2", "3"]) {
      pick({ group: "Players", choice });
    }
    expect(shownIds()).toEqual([13]);
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(pushState).toHaveBeenCalledOnce();
    expect(pushState).toHaveBeenCalledWith(null, "", "/u/Alice?players=3");
  });

  it("offers any, 1 to 9 and 10 or more", () => {
    renderBrowser();

    expect(
      radiosOf("Players").map((option) => option.labels?.[0]?.textContent)
    ).toEqual(["Any", "1", "2", "3", "4", "5", "6", "7", "8", "9", "10+"]);
  });
});

describe("CollectionBrowser's weight and rating", () => {
  it("narrows by weight as a thumb moves, announcing at once and adding one history entry once it rests", () => {
    vi.useFakeTimers();
    const { pushState } = renderBrowser();
    const lowest = slider("Lowest weight");
    expect(lowest.getAttribute("aria-valuetext")).toBe("weight from 1");

    enter({ control: lowest, value: "2.5", event: "input" });
    enter({ control: lowest, value: "3", event: "input" });

    expect(shownIds()).toEqual([3]);
    expect(lowest.getAttribute("aria-valuetext")).toBe("weight from 3");
    expect(liveText()).toBe("1 game");
    expect(container.textContent).toContain("3 to 5");
    expect(pushState).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(pushState).toHaveBeenCalledOnce();
    expect(pushState).toHaveBeenCalledWith(null, "", "/u/Alice?weight=3-5");
    expect(document.activeElement).toBe(lowest);
  });

  it.each([
    {
      name: "weight",
      address: "/u/Alice?weight=3-3",
      initialQuery: query({ weight: { min: 3, max: 3 } }),
      thumbs: ["Lowest weight", "Highest weight"],
      at: 3,
    },
  ])(
    "widens a $name range whose thumbs meet at the midpoint, dragged down",
    ({ address, initialQuery, thumbs, at }) => {
      renderBrowser({ address, initialQuery });
      const [lowest = "", highest = ""] = thumbs;
      act(() => {
        slider(highest).dispatchEvent(
          new PointerEvent("pointerdown", { bubbles: true })
        );
      });

      enter({
        control: slider(highest),
        value: String(at - 0.5),
        event: "input",
      });
      enter({
        control: slider(highest),
        value: String(at - 1),
        event: "input",
      });

      expect(slider(lowest).value).toBe(String(at - 1));
      expect(slider(highest).value).toBe(String(at));
      expect(container.textContent).toContain(`${at - 1} to ${at}`);
    }
  );

  it("stops a thumb at the other, so the range never turns inside out", () => {
    renderBrowser({ initialQuery: query({ weight: { min: 2, max: 3 } }) });
    const highest = slider("Highest weight");

    enter({ control: highest, value: "1", event: "input" });

    expect(highest.value).toBe("2");
    expect(highest.getAttribute("aria-valuetext")).toBe("weight to 2");
    expect(slider("Lowest weight").value).toBe("2");
  });

  it("clears the weight filter when both thumbs are back at the ends", () => {
    vi.useFakeTimers();
    const { pushState } = renderBrowser({
      initialQuery: query({ weight: { min: 3, max: 5 } }),
      address: "/u/Alice?weight=3-5",
    });

    enter({ control: slider("Lowest weight"), value: "1", event: "input" });
    act(() => {
      vi.advanceTimersByTime(500);
    });

    expect(shownIds()).toEqual([3, 13]);
    expect(container.textContent).toContain("Any");
    expect(pushState).toHaveBeenCalledWith(null, "", "/u/Alice");
  });

  it("narrows by the lowest rating picked, reading the owner's vote over BGG's average", () => {
    vi.useFakeTimers();
    const { pushState } = renderBrowser();

    pick({ group: "Rating", choice: "7+" });

    expect(shownIds()).toEqual([3]);
    rest();
    expect(pushState).toHaveBeenLastCalledWith(null, "", "/u/Alice?rating=7");
    expect(liveText()).toBe("1 game");

    pick({ group: "Rating", choice: "Any" });

    expect(shownIds()).toEqual([3, 13]);
  });

  it("offers any and each half step from 5 up, and says what the rating reads", () => {
    renderBrowser();

    expect(
      radiosOf("Rating").map((option) => option.labels?.[0]?.textContent)
    ).toEqual([
      "Any",
      "5+",
      "5.5+",
      "6+",
      "6.5+",
      "7+",
      "7.5+",
      "8+",
      "8.5+",
      "9+",
      "9.5+",
    ]);
    const hintId =
      container
        .querySelector("#rail-rating")
        ?.getAttribute("aria-describedby") ?? "";
    expect(container.querySelector(`#${hintId}`)?.textContent).toBe(
      "The owner's own rating where they gave one, else BGG's average."
    );
  });

  it("marks each filter that is set, and none left at its default", () => {
    renderBrowser({
      initialQuery: query({ players: 3, weight: { min: 2, max: 5 } }),
    });
    const marked = () =>
      [...container.querySelectorAll("[data-set]")].map(
        (control) => control.id || control.textContent
      );

    expect(marked()).toEqual(["rail-players", "2 to 5"]);

    pick({ group: "Players", choice: "Any" });
    pick({ group: "Rating", choice: "5+" });

    expect(marked()).toEqual(["2 to 5", "rail-rating"]);
  });
});

describe("CollectionBrowser's empty states", () => {
  it("says the chosen shelves hold no games, linking to the collection on BGG", () => {
    renderBrowser({ initialQuery: query({ shelves: ["forTrade"] }) });

    expect(container.textContent).toContain("No games on these shelves yet.");
    expect(
      button("Alice's collection on BoardGameGeek\u00a0").getAttribute("href")
    ).toBe("https://boardgamegeek.com/collection/user/Alice");
    expect(shownIds()).toEqual([]);
  });

  it("keeps an empty shelf listed while it is chosen, and hands its focus to the shelves once it is unchecked and gone", () => {
    renderBrowser({ initialQuery: query({ shelves: ["owned", "forTrade"] }) });

    act(() => {
      inputLabelled("Owned").click();
    });

    expect(container.textContent).toContain("No games on these shelves yet.");
    expect(liveText()).toBe("0 games");

    act(() => {
      inputLabelled("For trade").focus();
      inputLabelled("For trade").click();
    });

    expect(container.querySelector("#rail-shelf-for-trade")).toBeNull();
    expect(document.activeElement?.querySelector("legend")?.textContent).toBe(
      "Shelves"
    );
    expect(shownIds()).toEqual([2, 3, 13, 40]);
  });

  it("says the filters leave no games, and lets the visitor clear them", () => {
    const { pushState } = renderBrowser({
      initialQuery: query({
        shelves: ["owned", "wishlist"],
        sort: "year",
        search: "zzz",
        players: 3,
      }),
    });
    expect(container.textContent).toContain("No games match these filters.");
    expect(container.textContent).not.toContain("No games on these shelves");
    const clear = [...container.querySelectorAll("a")].filter(
      (link) => link.textContent === "Clear filters"
    );
    expect(clear.map((link) => link.getAttribute("href"))).toEqual([
      "/u/Alice?shelf=owned&shelf=wishlist&sort=year",
      "/u/Alice?shelf=owned&shelf=wishlist&sort=year",
    ]);

    const fromEmptyState = clear[1];
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });
    act(() => {
      fromEmptyState?.focus();
      fromEmptyState?.dispatchEvent(click);
    });

    expect(click.defaultPrevented).toBe(true);
    expect(shownIds()).toEqual([13, 2, 3, 40]);
    expect(inputLabelled("Search names and tags").value).toBe("");
    expect(radio({ group: "Players", choice: "Any" }).checked).toBe(true);
    expect(selectLabelled("Sort by").value).toBe("year");
    expect(document.activeElement).toBe(labelled("Search names and tags"));
    expect(pushState).toHaveBeenCalledWith(
      null,
      "",
      "/u/Alice?shelf=owned&shelf=wishlist&sort=year"
    );
    expect(container.textContent).not.toContain("No games match");
  });

  it("lets a modified click on Clear filters open the link where the visitor asked", () => {
    renderBrowser({ initialQuery: query({ search: "zzz" }) });

    const click = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      ctrlKey: true,
    });
    const link =
      container.querySelector<HTMLAnchorElement>('a[href="/u/Alice"]');
    act(() => {
      link?.dispatchEvent(click);
    });

    expect(click.defaultPrevented).toBe(false);
    expect(inputLabelled("Search names and tags").value).toBe("zzz");
  });

  it("says the shelves are empty, over the filters, when both leave nothing", () => {
    renderBrowser({
      initialQuery: query({ shelves: ["forTrade"], search: "zzz" }),
    });

    expect(container.textContent).toContain("No games on these shelves yet.");
    expect(container.textContent).not.toContain("No games match");
  });

  it("shows no empty state and no count while nothing is stored", () => {
    renderBrowser({ items: null });

    expect(container.textContent).not.toContain("No games");
    expect(container.querySelector("header")?.textContent).toBe(
      "Alice’s collectionCopy linkCopiedView on BoardGameGeek"
    );
    expect(container.textContent).toContain("Updated just now");
  });
});

describe("CollectionBrowser's address", () => {
  it("rewrites an address holding defaults, junk or repeats to its plain form, adding no history entry", () => {
    const address =
      "/u/Alice?sort=name&shelf=wishlist&shelf=wishlist&view=wall&junk=1";
    const { pushState, replaceState } = renderBrowser({
      address,
      initialQuery: parseCollectionQuery(
        new URLSearchParams(address.split("?")[1])
      ),
    });

    expect(replaceState).toHaveBeenCalledOnce();
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/u/Alice?shelf=wishlist"
    );
    expect(pushState).not.toHaveBeenCalled();
    expect(shownIds()).toEqual([2, 40]);
  });

  it("takes up the state the address names when the page was rendered in another", () => {
    const { pushState } = renderBrowser({
      address: "/u/Alice?shelf=wishlist",
      initialQuery: query(),
    });

    expect(shownIds()).toEqual([2, 40]);
    expect(inputLabelled("Wishlist").checked).toBe(true);
    expect(inputLabelled("Owned").checked).toBe(false);
    expect(pushState).not.toHaveBeenCalled();
  });

  it("leaves the state alone when Back leaves for another route", () => {
    renderBrowser();
    act(() => {
      inputLabelled("Wishlist").click();
    });

    act(() => {
      window.history.replaceState(null, "", "/about?shelf=forTrade");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(shownIds()).toEqual([2, 3, 13, 40]);
    expect(liveText()).toBe("4 games");
  });

  it("speaks a count again when a change leaves it the same", () => {
    renderBrowser({
      initialQuery: query({ shelves: ["owned", "preordered", "forTrade"] }),
    });
    act(() => {
      inputLabelled("For trade").click();
    });
    const first = container.querySelector(
      `.${browserStyles.liveRegion} > span`
    );
    expect(first?.textContent).toBe("2 games");

    act(() => {
      inputLabelled("Pre-ordered").click();
    });

    const second = container.querySelector(
      `.${browserStyles.liveRegion} > span`
    );
    expect(second?.textContent).toBe("2 games");
    expect(second).not.toBe(first);
  });

  it("leaves an address already in its plain form as it is", () => {
    const { replaceState } = renderBrowser({
      address: "/u/Alice?shelf=owned&shelf=wishlist&q=az",
      initialQuery: query({ shelves: ["owned", "wishlist"], search: "az" }),
    });

    expect(replaceState).not.toHaveBeenCalled();
  });

  it("brings back the state of an earlier history entry on back", () => {
    renderBrowser();
    act(() => {
      inputLabelled("Wishlist").click();
    });
    expect(shownIds()).toEqual([2, 3, 13, 40]);

    act(() => {
      window.history.replaceState(null, "", "/u/Alice");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(shownIds()).toEqual([3, 13]);
    expect(inputLabelled("Wishlist").checked).toBe(false);
    expect(liveText()).toBe("2 games");
  });

  it("draws the state Back brings back in the step's own commit, never the state it left first", () => {
    renderBrowser();
    act(() => {
      inputLabelled("Wishlist").click();
    });
    expect(shownIds()).toEqual([2, 3, 13, 40]);

    window.history.replaceState(null, "", "/u/Alice");
    // Dispatched as the browser does, then only the step's urgent commit is run.
    window.dispatchEvent(new PopStateEvent("popstate"));
    flushSync(() => undefined);

    expect(shownIds()).toEqual([3, 13]);
    act(() => undefined);
  });

  it("links each game to its page in the state shown", () => {
    renderBrowser();
    enter({
      control: selectLabelled("Sort by"),
      value: "year",
      event: "change",
    });

    expect(
      container.querySelector('a[href*="/g/13"]')?.getAttribute("href")
    ).toBe("/u/Alice/g/13-catan?sort=year");
  });
});

/** No view is on the page the probe runs on. */
const NO_VIEW = { current: null };

/** The view each render of `ViewProbe` drew the games in, in render order. */
const probedViews: (string | null)[] = [];

/** Runs the browser's state hook on a bare address and records the view each render draws. */
function ViewProbe() {
  const state = useCollectionBrowser({
    items: ITEMS,
    tags: [],
    viewRef: NO_VIEW,
  });
  probedViews.push(state.shownQuery.view);

  return null;
}

/** Shows the tag dialog, since nothing in a closed one takes focus and jsdom opens no modal. */
function openTagDialog(): void {
  container.querySelector("dialog")?.setAttribute("open", "");
}

/** The tag list's check with this full name, its count included. */
function tagCheck(name: string): HTMLElement {
  const found = container.querySelector<HTMLElement>(
    `input[aria-label="${name}"]`
  );
  if (found === null) {
    throw new Error(`No tag is named ${name}`);
  }

  return found;
}

/** The rail's button that turns the sort's direction, named after the direction it shows. */
function directionButton(): HTMLButtonElement {
  const found = container.querySelector<HTMLButtonElement>(
    'button[aria-label^="Sort direction"]'
  );
  if (found === null) {
    throw new Error("The rail has no direction button.");
  }

  return found;
}

/** The view picker's links, with the one marked current. */
function viewLinks(): {
  text: string;
  href: string | null;
  current: boolean;
}[] {
  const picker = container.querySelector('nav[aria-label="View"]');

  return [...(picker?.querySelectorAll("a") ?? [])].map((link) => ({
    text: link.textContent ?? "",
    href: link.getAttribute("href"),
    current: link.getAttribute("aria-current") === "true",
  }));
}

/** Which view the games are drawn in, from the list's own class. */
function drawnView(): string | null {
  const list = container.querySelector('ul[aria-label="Games"]');
  if (list === null) {
    return null;
  }
  const views = { column: "column", grid: "grid", spine: "spines" };
  const found = Object.entries(views).find(([, name]) => {
    const className = viewStyles[name];
    return className !== undefined && list.classList.contains(className);
  });

  return found === undefined ? null : found[0];
}

describe("CollectionBrowser's views", () => {
  it("opens in the column with no view chosen, the picker marking it and linking each view's address", () => {
    renderBrowser({ initialQuery: query({ sort: "year" }) });

    expect(drawnView()).toBe("column");
    expect(viewLinks()).toEqual([
      { text: "Column", href: "/u/Alice?sort=year&view=column", current: true },
      { text: "Grid", href: "/u/Alice?sort=year&view=grid", current: false },
      { text: "Spines", href: "/u/Alice?sort=year&view=spine", current: false },
    ]);
  });

  it("redraws the same games in a picked view, adding a history entry, keeping it on the device and focus on the link", () => {
    const { pushState } = renderBrowser();
    const grid = button("Grid");
    const click = new MouseEvent("click", { bubbles: true, cancelable: true });

    act(() => {
      grid.focus();
      grid.dispatchEvent(click);
    });

    expect(click.defaultPrevented).toBe(true);
    expect(drawnView()).toBe("grid");
    expect(shownIds()).toEqual([3, 13]);
    expect(pushState).toHaveBeenCalledOnce();
    expect(pushState).toHaveBeenCalledWith(null, "", "/u/Alice?view=grid");
    expect(window.localStorage.getItem("meeplewall:collection-view")).toBe(
      "grid"
    );
    expect(viewLinks().map((link) => link.current)).toEqual([
      false,
      true,
      false,
    ]);
    expect(document.activeElement).toBe(button("Grid"));
    expect(liveText()).toBe("Grid, 2 games");
  });

  it("keeps the picked column on the device too, naming it in the address so the next collection opens in it", () => {
    window.localStorage.setItem("meeplewall:collection-view", "spine");
    const { pushState } = renderBrowser({
      initialQuery: query({ view: "spine" }),
    });

    act(() => {
      button("Column").click();
    });

    expect(drawnView()).toBe("column");
    expect(pushState).toHaveBeenCalledWith(null, "", "/u/Alice?view=column");
    expect(window.localStorage.getItem("meeplewall:collection-view")).toBe(
      "column"
    );
  });

  it("keeps the column an address names on a device that keeps another view, the address still naming it", () => {
    window.localStorage.setItem("meeplewall:collection-view", "grid");
    const { replaceState } = renderBrowser({
      address: "/u/Alice?view=column",
      initialQuery: query({ view: "column" }),
    });

    expect(drawnView()).toBe("column");
    expect(replaceState).not.toHaveBeenCalled();
    expect(window.location.search).toBe("?view=column");
    expect(viewLinks().map((link) => link.current)).toEqual([
      true,
      false,
      false,
    ]);
  });

  it("takes up the stored view over a view the address names wrongly", () => {
    window.localStorage.setItem("meeplewall:collection-view", "grid");
    const address = "/u/Alice?view=wall";
    const { replaceState } = renderBrowser({
      address,
      initialQuery: parseCollectionQuery(new URLSearchParams("view=wall")),
    });

    expect(drawnView()).toBe("grid");
    expect(replaceState).toHaveBeenCalledWith(null, "", "/u/Alice?view=grid");
  });

  it("draws the stored view in the render the load's layout effect starts, not after a deferred one", () => {
    window.localStorage.setItem("meeplewall:collection-view", "spine");
    window.history.replaceState(null, "", "/u/Alice");
    probedViews.length = 0;

    act(() => {
      root.render(<ViewProbe />);
    });

    // The first render is the server's HTML, hydrated; the next is the layout effect's.
    expect(probedViews.slice(0, 2)).toEqual([null, "spine"]);
  });

  it("lets a modified click on a view open its address where the visitor asked, remembering nothing", () => {
    renderBrowser();
    const click = new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      metaKey: true,
    });

    act(() => {
      button("Spines").dispatchEvent(click);
    });

    expect(click.defaultPrevented).toBe(false);
    expect(drawnView()).toBe("column");
    expect(
      window.localStorage.getItem("meeplewall:collection-view")
    ).toBeNull();
  });

  // The only test here whose write is refused: the warning is logged once a page.
  it("changes the view even where the browser refuses to keep it, logging the refusal once", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    renderBrowser();

    act(() => {
      button("Spines").click();
    });
    act(() => {
      button("Grid").click();
    });
    act(() => {
      button("Spines").click();
    });

    expect(drawnView()).toBe("spine");
    const lines = warn.mock.calls
      .map(([line]) => String(line))
      .filter((line) => line.includes("meeplewall:collection-view"));
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      level: "warn",
      message: "Browser storage write failed",
    });
    expect(Object.keys(JSON.parse(lines[0] ?? "")).sort()).toEqual([
      "error",
      "level",
      "message",
      "storageKey",
      "time",
    ]);
  });

  it("takes up the stored view on an address that names none, writing it in without a history entry", () => {
    window.localStorage.setItem("meeplewall:collection-view", "spine");
    const { pushState, replaceState } = renderBrowser({
      initialQuery: query({ sort: "year" }),
    });

    expect(drawnView()).toBe("spine");
    expect(viewLinks().map((link) => link.current)).toEqual([
      false,
      false,
      true,
    ]);
    expect(replaceState).toHaveBeenCalledOnce();
    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/u/Alice?sort=year&view=spine"
    );
    expect(pushState).not.toHaveBeenCalled();
  });

  it("opens the view an address names over the stored one, and leaves the stored one as it was", () => {
    window.localStorage.setItem("meeplewall:collection-view", "spine");
    const { replaceState } = renderBrowser({
      initialQuery: query({ view: "grid" }),
    });

    expect(drawnView()).toBe("grid");
    expect(replaceState).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("meeplewall:collection-view")).toBe(
      "spine"
    );
  });

  it("stays in the column where the stored view is junk or storage cannot be read", () => {
    window.localStorage.setItem("meeplewall:collection-view", "shelf");
    const first = renderBrowser();
    expect(drawnView()).toBe("column");
    expect(first.replaceState).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    root = createRoot(container);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    renderBrowser();

    expect(drawnView()).toBe("column");
  });

  it("shows the column on Back to an entry that names no view, whatever view the device keeps", () => {
    window.localStorage.setItem("meeplewall:collection-view", "grid");
    renderBrowser({ initialQuery: query({ view: "grid" }) });
    window.history.replaceState(null, "", "/u/Alice");

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(drawnView()).toBe("column");
  });

  it("names the view a history entry shows when Back or Forward changes the view, and the count alone when it does not", () => {
    renderBrowser();
    act(() => {
      button("Grid").click();
    });

    window.history.replaceState(null, "", "/u/Alice?view=grid&sort=year");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(liveText()).toBe("2 games");

    window.history.replaceState(null, "", "/u/Alice?view=spine");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(liveText()).toBe("Spines, 2 games");
  });

  it("brings back the view of an earlier history entry on back", () => {
    renderBrowser();
    act(() => {
      button("Grid").click();
    });
    window.history.replaceState(null, "", "/u/Alice");

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(drawnView()).toBe("column");
    expect(window.localStorage.getItem("meeplewall:collection-view")).toBe(
      "grid"
    );
  });
});

describe("CollectionBrowser on a phone", () => {
  const PHONE_QUERY = "(max-width: 767.98px)";

  beforeEach(() => {
    vi.stubGlobal("matchMedia", (media: string) => ({
      matches: media === PHONE_QUERY,
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  });

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    vi.unstubAllGlobals();
  });

  function opener(): HTMLElement {
    const found = container.querySelector<HTMLElement>(
      'button[aria-label^="Sort and filter"]'
    );
    if (found === null) {
      throw new Error("No button opens the filters");
    }

    return found;
  }

  /** The dialog of the sort and filters, given the modal methods jsdom lacks. */
  function filterDialog(): HTMLDialogElement {
    const dialog = selectLabelled("Sort by").closest("dialog");
    if (dialog === null) {
      throw new Error("The sort is in no dialog");
    }
    dialog.showModal = vi.fn(() => dialog.setAttribute("open", ""));
    dialog.close = vi.fn(() => dialog.removeAttribute("open"));

    return dialog;
  }

  it("opens the sort and filters in a dialog, whose button says how many games they leave", () => {
    renderBrowser();
    const dialog = filterDialog();

    act(() => opener().click());
    expect(dialog.open).toBe(true);
    act(() => radio({ group: "Players", choice: "2" }).click());

    expect(opener().getAttribute("aria-label")).toBe("Sort and filter, 1 set");
    const show = [...dialog.querySelectorAll("button")].find((candidate) =>
      candidate.textContent?.startsWith("Show ")
    );
    expect(show?.textContent).toMatch(/^Show \d+ games?$/);
    act(() => show?.click());
    expect(dialog.open).toBe(false);
  });

  it("keeps the dialog closed for an address that sets a filter, whose count its button says", () => {
    renderBrowser({ initialQuery: query({ players: 2 }) });

    expect(filterDialog().open).toBe(false);
    expect(opener().getAttribute("aria-label")).toBe("Sort and filter, 1 set");
  });

  it("clears the filters from the dialog, focus on its title, since the link hides", () => {
    renderBrowser({ initialQuery: query({ players: 2 }) });
    const dialog = filterDialog();
    act(() => opener().click());
    const clear = [...dialog.querySelectorAll("a")].find(
      (link) => link.textContent === "Clear filters"
    );

    act(() => clear?.click());

    expect(opener().getAttribute("aria-label")).toBe("Sort and filter");
    expect(dialog.open).toBe(true);
    expect(document.activeElement).toBe(dialog.querySelector("h2"));
  });

  it.each([
    { where: "above the window", top: -900, isScrolled: true },
    { where: "in sight", top: 200, isScrolled: false },
  ])(
    "shows a changed list from its start when that is $where: $isScrolled",
    ({ top, isScrolled }) => {
      const scrollIntoView = vi.fn();
      Object.defineProperty(Element.prototype, "scrollIntoView", {
        value: scrollIntoView,
        configurable: true,
      });
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
        () => new DOMRect(0, top, 300, 200)
      );
      renderBrowser();
      scrollIntoView.mockClear();

      enter({
        control: inputLabelled("Search names and tags"),
        value: "cat",
        event: "input",
      });

      expect(scrollIntoView).toHaveBeenCalledTimes(isScrolled ? 1 : 0);
    }
  );
});

describe("CollectionBrowser beside an open game", () => {
  /** Every element shown, as a laid-out page has them, and the window 800 px tall. */
  function layOut({ entryTop = 100 }: { entryTop?: number } = {}) {
    const rect = new DOMRect(0, 0, 1, 1);
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(() =>
      Object.assign([rect], {
        item: (index: number) => (index === 0 ? rect : null),
      })
    );
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, entryTop, 300, 200)
    );
    const scrollIntoView = vi.fn();
    Object.defineProperty(Element.prototype, "scrollIntoView", {
      value: scrollIntoView,
      configurable: true,
    });

    return { scrollIntoView };
  }

  afterEach(() => {
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
    vi.unstubAllGlobals();
  });

  function heading(): HTMLElement | null {
    return container.querySelector("h1, h2");
  }

  /** Renders the browser with `gId` open beside it, or none, in the state `initialQuery` names. */
  function openGame(
    gId: string | null,
    { initialQuery = query() }: { initialQuery?: CollectionQuery } = {}
  ) {
    navigation.params = gId === null ? {} : { gId };
    const path = gId === null ? "/u/Alice" : `/u/Alice/g/${gId}`;
    window.history.replaceState(
      null,
      "",
      `${path}${collectionQueryString(initialQuery)}`
    );
    act(() => {
      root.render(browser({ initialQuery }));
    });
  }

  /** Stubs matchMedia so only `matching` matches. */
  function stubMedia(matching: string | null) {
    vi.stubGlobal("matchMedia", (media: string) => ({
      matches: media === matching,
      media,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
  }

  function entryLink(bggId: number): HTMLAnchorElement | null {
    return container.querySelector(
      `[data-entry-id="${bggId}"] a[href]:not([tabindex="-1"])`
    );
  }

  it("writes a rail change with a game open through the router, without scrolling, so the pane's links follow the new state", () => {
    openGame("13-catan");
    const pushState = vi.spyOn(window.history, "pushState");
    const replaceState = vi.spyOn(window.history, "replaceState");

    enter({
      control: selectLabelled("Sort by"),
      value: "year",
      event: "change",
    });

    expect(navigation.push).toHaveBeenCalledWith(
      "/u/Alice/g/13-catan?sort=year",
      {
        scroll: false,
      }
    );
    expect(pushState).not.toHaveBeenCalled();
    expect(replaceState).not.toHaveBeenCalled();
    expect(opening.source).toBe("rail");
  });

  it.each([
    { width: "beside the collection", sheet: null },
    { width: "below 1200 px", sheet: SHEET_QUERY },
  ])(
    "writes a rail change while the open game closes $width on the collection's own address, the close's navigation taken over and noted as none that keeps the game",
    ({ sheet }) => {
      stubMedia(sheet);
      openGame("13-catan");
      const closing = document.createElement("div");
      closing.setAttribute("data-game-closing", "1");
      document.body.append(closing);
      const before = navigationsNoted();

      enter({
        control: selectLabelled("Sort by"),
        value: "year",
        event: "change",
      });

      expect(navigation.push).toHaveBeenCalledWith("/u/Alice?sort=year", {
        scroll: false,
      });
      expect(navigationsNoted()).toBe(before);
      expect(closing.hasAttribute("data-game-close-taken")).toBe(true);
      closing.remove();
    }
  );

  it("gives up another game on its way before it writes the open game's address", () => {
    openGame("13-catan");
    const cancelOpening = vi.fn(() => {
      expect(navigation.push).not.toHaveBeenCalled();
      return true;
    });
    act(() => {
      root.render(
        <CancelOpeningContext value={cancelOpening}>
          {browser()}
        </CancelOpeningContext>
      );
    });

    enter({
      control: selectLabelled("Sort by"),
      value: "year",
      event: "change",
    });

    expect(cancelOpening).toHaveBeenCalledTimes(1);
    expect(navigation.push).toHaveBeenCalledTimes(1);
  });

  it("gives nothing up again as it takes over a close, which would bring the sheet back", () => {
    openGame("13-catan");
    const closing = document.createElement("div");
    closing.setAttribute("data-game-closing", "1");
    document.body.append(closing);
    onTestFinished(() => closing.remove());
    const cancelOpening = vi.fn(() => true);
    act(() => {
      root.render(
        <CancelOpeningContext value={cancelOpening}>
          {browser()}
        </CancelOpeningContext>
      );
    });

    enter({
      control: selectLabelled("Sort by"),
      value: "year",
      event: "change",
    });

    expect(cancelOpening).not.toHaveBeenCalled();
    expect(navigation.push).toHaveBeenCalledTimes(1);
  });

  it("notes a rail change it writes through the router with a game open as a navigation that keeps the game", () => {
    openGame("13-catan");
    const before = navigationsNoted();

    enter({
      control: selectLabelled("Sort by"),
      value: "year",
      event: "change",
    });

    expect(navigationsNoted()).toBe(before + 1);
  });

  it("replaces the open game's address through the router once typing settles", () => {
    vi.useFakeTimers();
    openGame("13-catan");
    const replaceState = vi.spyOn(window.history, "replaceState");

    enter({
      control: inputLabelled("Search names and tags"),
      value: "ca",
      event: "input",
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });

    expect(navigation.replace).toHaveBeenCalledWith(
      "/u/Alice/g/13-catan?q=ca",
      {
        scroll: false,
      }
    );
    expect(replaceState).not.toHaveBeenCalled();
  });

  it("writes the held search before the collection opens a game clicked within the pause, and opens it", () => {
    vi.useFakeTimers();
    stubMedia(null);
    window.history.replaceState(null, "", "/u/Alice");
    act(() => {
      root.render(<CollectionSplit collection={browser()} pane={null} />);
    });
    const replaceState = vi.spyOn(window.history, "replaceState");
    enter({
      control: inputLabelled("Search names and tags"),
      value: "ca",
      event: "input",
    });

    act(() => {
      entryLink(13)?.click();
    });

    expect(replaceState).toHaveBeenCalledWith(null, "", "/u/Alice?q=ca");
    expect(navigation.push).toHaveBeenCalledWith("/u/Alice/g/13-catan?q=ca", {
      scroll: false,
    });
    expect(replaceState.mock.invocationCallOrder[0]).toBeLessThan(
      navigation.push.mock.invocationCallOrder[0] ?? 0
    );
  });

  it("writes the held search straight into the history before a link is followed with a game open, which the router's own write could lose", () => {
    vi.useFakeTimers();
    stubMedia(null);
    navigation.params = { gId: "13-catan" };
    window.history.replaceState(null, "", "/u/Alice/g/13-catan");
    act(() => {
      root.render(<CollectionSplit collection={browser()} pane={null} />);
    });
    const replaceState = vi.spyOn(window.history, "replaceState");
    enter({
      control: inputLabelled("Search names and tags"),
      value: "bra",
      event: "input",
    });

    act(() => {
      entryLink(3)?.click();
    });

    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/u/Alice/g/13-catan?q=bra"
    );
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(replaceState.mock.invocationCallOrder[0]).toBeLessThan(
      navigation.push.mock.invocationCallOrder[0] ?? 0
    );
  });

  it("lets a held search settle through the router past a link that opens a new tab, so the open game's links still follow it", () => {
    vi.useFakeTimers();
    stubMedia(null);
    openGame("13-catan");
    const replaceState = vi.spyOn(window.history, "replaceState");
    enter({
      control: inputLabelled("Search names and tags"),
      value: "bra",
      event: "input",
    });

    act(() => {
      container.querySelector<HTMLAnchorElement>('a[target="_blank"]')?.click();
    });
    expect(replaceState).not.toHaveBeenCalled();
    act(() => {
      vi.runOnlyPendingTimers();
    });

    expect(navigation.replace).toHaveBeenCalledWith(
      "/u/Alice/g/13-catan?q=bra",
      {
        scroll: false,
      }
    );
  });

  it("writes a search that settles while the open game closes on the collection's address as a new entry, so Back still finds the game", () => {
    vi.useFakeTimers();
    stubMedia(null);
    openGame("13-catan");
    const closing = document.createElement("div");
    closing.setAttribute("data-game-closing", "1");
    document.body.append(closing);
    enter({
      control: inputLabelled("Search names and tags"),
      value: "ca",
      event: "input",
    });

    act(() => {
      vi.runOnlyPendingTimers();
    });

    expect(navigation.push).toHaveBeenCalledWith("/u/Alice?q=ca", {
      scroll: false,
    });
    expect(navigation.replace).not.toHaveBeenCalled();
    closing.remove();
  });

  it.each([
    { change: "a search typed", act: "search" },
    { change: "a shelf picked", act: "shelf" },
  ])(
    "speaks the count of the state Back brings back after $change while the open game closed, though the router redraws the page first",
    ({ act: change }) => {
      vi.useFakeTimers();
      stubMedia(SHEET_QUERY);
      // The router's own listener, added before the page's, draws the entry it goes back to.
      function redraw() {
        flushSync(() => {
          root.render(browser());
        });
      }
      window.addEventListener("popstate", redraw);
      try {
        openGame("13-catan");
        const closing = document.createElement("div");
        closing.setAttribute("data-game-closing", "1");
        document.body.append(closing);
        if (change === "search") {
          enter({
            control: inputLabelled("Search names and tags"),
            value: "ca",
            event: "input",
          });
          act(() => {
            vi.runOnlyPendingTimers();
          });
        } else {
          act(() => {
            inputLabelled("Wishlist").click();
          });
        }
        closing.remove();
        expect(liveText()).not.toBe("");

        act(() => {
          window.history.replaceState(null, "", "/u/Alice/g/13-catan");
          window.dispatchEvent(new PopStateEvent("popstate"));
        });

        expect(shownIds()).toEqual([3, 13]);
        expect(liveText()).toBe("2 games");
      } finally {
        window.removeEventListener("popstate", redraw);
      }
    }
  );

  it("writes a held search straight into the history before a link while the open game closes, on the address as it is", () => {
    vi.useFakeTimers();
    stubMedia(null);
    openGame("13-catan");
    const closing = document.createElement("div");
    closing.setAttribute("data-game-closing", "1");
    document.body.append(closing);
    const replaceState = vi.spyOn(window.history, "replaceState");
    enter({
      control: inputLabelled("Search names and tags"),
      value: "bra",
      event: "input",
    });

    act(() => {
      entryLink(3)?.click();
    });

    expect(replaceState).toHaveBeenCalledWith(
      null,
      "",
      "/u/Alice/g/13-catan?q=bra"
    );
    expect(navigation.replace).not.toHaveBeenCalled();
    expect(closing.hasAttribute("data-game-close-taken")).toBe(false);
    closing.remove();
  });

  it("keeps a slider's held state from what closes a game, so it gets a history entry of its own", () => {
    vi.useFakeTimers();
    openGame(null);
    const held = new HeldNavigations();
    act(() => {
      root.render(
        <HeldNavigationsContext value={held}>
          {browser()}
        </HeldNavigationsContext>
      );
    });
    expect(held.search).toBe("");
    const pushState = vi.spyOn(window.history, "pushState");
    enter({ control: slider("Lowest weight"), value: "2", event: "input" });
    expect(held.search).toBe("");
    expect(pushState).not.toHaveBeenCalled();

    act(() => {
      vi.runOnlyPendingTimers();
    });

    expect(held.search).toBe("?weight=2-5");
    expect(pushState).toHaveBeenCalledTimes(1);
  });

  it("takes up an address it wrote before Back, as a game's link names it again", () => {
    openGame("13-catan");
    const wishlist = () => inputLabelled("Wishlist");
    act(() => wishlist().click());
    act(() => wishlist().click());
    act(() => {
      window.history.replaceState(
        null,
        "",
        "/u/Alice/g/13-catan?shelf=owned&shelf=wishlist"
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
      root.render(
        browser({ initialQuery: query({ shelves: ["owned", "wishlist"] }) })
      );
    });
    expect(wishlist()).toHaveProperty("checked", true);

    act(() => {
      window.history.replaceState(null, "", "/u/Alice/g/3-brass");
      root.render(browser());
    });

    expect(wishlist()).toHaveProperty("checked", false);
  });

  it("adds no second entry for the address the page is at once the game a sort was written beside has closed", () => {
    vi.useFakeTimers();
    openGame("13-catan");
    act(() => {
      directionButton().click();
    });
    expect(navigation.push).toHaveBeenCalledTimes(1);
    // The write lands, and then the visitor closes the game.
    const search = navigation.push.mock.calls[0]?.[0].split("?")[1] ?? "";
    noteNavigation();
    window.history.replaceState(null, "", `/u/Alice?${search}`);
    const pushState = vi.spyOn(window.history, "pushState");
    enter({ control: slider("Lowest weight"), value: "2", event: "input" });
    enter({ control: slider("Lowest weight"), value: "1", event: "input" });

    act(() => {
      vi.runOnlyPendingTimers();
    });

    expect(pushState).not.toHaveBeenCalled();
  });

  it("writes the state the address already has while a game's link that carries another is on its way", () => {
    openGame("13-catan");
    act(() => directionButton().click());
    // The open game's own link, followed before the write lands, takes that state along.
    const search = `?${navigation.push.mock.calls[0]?.[0].split("?")[1]}`;
    noteNavigation();
    noteRoutedState({ pathname: null, search });

    act(() => directionButton().click());

    expect(navigation.push).toHaveBeenCalledTimes(2);
    expect(navigation.push.mock.calls[1]?.[0]).toBe("/u/Alice/g/13-catan");
  });

  it("keeps what the visitor typed when the router lands an earlier write late", () => {
    vi.useFakeTimers();
    openGame("13-catan");
    enter({
      control: inputLabelled("Search names and tags"),
      value: "ca",
      event: "input",
    });
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    enter({
      control: inputLabelled("Search names and tags"),
      value: "cat",
      event: "input",
    });

    navigation.search = "q=ca";
    act(() => {
      root.render(
        <CollectionBoxViewStoreContext value={UNCHECKED_STORE}>
          <GameOpeningContext value={opening}>
            <TagPicksContext value={new TagPicks()}>
              <CollectionBrowser
                username="Alice"
                shelves={SHELVES}
                items={ITEMS}
                tags={[]}
              >
                <p>Updated just now</p>
              </CollectionBrowser>
            </TagPicksContext>
          </GameOpeningContext>
        </CollectionBoxViewStoreContext>
      );
    });

    expect(inputLabelled("Search names and tags").value).toBe("cat");
  });

  it("heads the page with the collection's title alone, and gives the game the page's heading once one opens", () => {
    renderBrowser();
    expect(heading()?.tagName).toBe("H1");
    expect(heading()?.textContent).toBe("Alice\u2019s collection");

    openGame("13-catan");

    expect(heading()?.tagName).toBe("H2");
    expect(container.querySelector("h1")).toBeNull();
  });

  it("hides the view's own 3D switch and line in their room while a game is open, so the open box's are the only ones", () => {
    renderBrowser();
    const wallSwitch = container.querySelector("[data-game-open]");
    expect(wallSwitch?.querySelector('[role="status"]')).not.toBeNull();
    expect(wallSwitch?.getAttribute("data-game-open")).toBe("false");

    openGame("13-catan");

    expect(wallSwitch?.getAttribute("data-game-open")).toBe("true");
    const css = readFileSync(
      join(import.meta.dirname, "CollectionBrowser.module.css"),
      "utf8"
    );
    expect(css).toMatch(
      /\.wallSwitch\[data-game-open="true"\] \{\s*visibility: hidden;\s*\}/
    );
  });

  it("leaves the page's heading to the pane on a malformed game address, whose not-found page holds it", () => {
    openGame("foo");

    expect(heading()?.tagName).toBe("H2");
  });

  it("takes Back to a game of the same collection as the collection, bringing back that entry's state", () => {
    renderBrowser();
    act(() => {
      inputLabelled("Wishlist").click();
    });

    act(() => {
      window.history.replaceState(null, "", "/u/Alice/g/13-catan");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(shownIds()).toEqual([3, 13]);
    expect(inputLabelled("Wishlist").checked).toBe(false);
  });

  it("takes up the state of an address the router moves to", () => {
    renderBrowser();

    navigation.search = "shelf=wishlist";
    window.history.replaceState(null, "", "/u/Alice?shelf=wishlist");
    act(() => {
      root.render(
        <CollectionBoxViewStoreContext value={UNCHECKED_STORE}>
          <GameOpeningContext value={opening}>
            <CollectionBrowser
              username="Alice"
              shelves={SHELVES}
              items={ITEMS}
              tags={[]}
            >
              <p>Updated just now</p>
            </CollectionBrowser>
          </GameOpeningContext>
        </CollectionBoxViewStoreContext>
      );
    });

    expect(shownIds()).toEqual([2, 40]);
    expect(inputLabelled("Wishlist").checked).toBe(true);
  });

  it("clears a count it spoke for an earlier state when the router moves to an address the visitor did not pick here", () => {
    renderBrowser();
    act(() => {
      inputLabelled("Wishlist").click();
    });
    expect(liveText()).toBe("4 games");

    window.history.replaceState(null, "", "/u/Alice?shelf=wishlist");
    act(() => {
      root.render(browser({ initialQuery: query({ shelves: ["wishlist"] }) }));
    });

    expect(shownIds()).toEqual([2, 40]);
    expect(liveText()).toBe("");
  });

  it("scrolls a game loaded directly, or reached by Back or Forward, to the window's middle at once", () => {
    layOut({ entryTop: 1000 });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    window.history.replaceState(null, "", "/u/Alice/g/13-catan");
    navigation.params = { gId: "13-catan" };
    act(() => {
      root.render(browser());
    });

    expect(scrollTo).toHaveBeenCalledOnce();
    expect(scrollTo).toHaveBeenCalledWith({
      top: 1000 + 100 - window.innerHeight / 2,
      behavior: "instant",
    });

    opening.record({ source: "history", focused: null });
    openGame("3-brass");

    expect(scrollTo).toHaveBeenCalledTimes(2);
  });

  it("leaves a game loaded directly where the visitor scrolled the page while it loaded, its entry off screen", () => {
    layOut({ entryTop: 1000 });
    vi.spyOn(window, "scrollY", "get").mockReturnValue(150);
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    window.history.replaceState(null, "", "/u/Alice/g/13-catan");
    navigation.params = { gId: "13-catan" };
    act(() => {
      root.render(browser());
    });

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("names the view by the collection's title, so focus landing on it says where it is", () => {
    renderBrowser();
    const view = container.querySelector("#collection-view");

    expect(view?.tagName).toBe("SECTION");
    expect(
      document.getElementById(view?.getAttribute("aria-labelledby") ?? "")
        ?.textContent
    ).toBe("Alice\u2019s collection");
  });

  it("puts focus on the base game's name when an expansion the column names without a link closes", () => {
    layOut();
    openGame("926-catan-seafarers");

    openGame(null);

    expect(document.activeElement?.textContent).toBe("CATAN");
  });

  it("puts focus back on the base game's spine for an expansion closed from a spine's list, which the view keeps hidden", () => {
    layOut();
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(
      function shownRects(this: Element) {
        const rect = new DOMRect(0, 0, 1, 1);
        const rects = this.closest("[hidden]") === null ? [rect] : [];
        return Object.assign(rects, {
          item: (index: number) => rects[index] ?? null,
        });
      }
    );
    const spines = query({ view: "spine" });
    openGame("926-catan-seafarers", { initialQuery: spines });

    openGame(null, { initialQuery: spines });

    expect(
      document.activeElement
        ?.closest("[data-entry-id]")
        ?.getAttribute("data-entry-id")
    ).toBe("13");
    expect(document.activeElement?.tagName).toBe("A");
    expect(document.activeElement?.closest("[hidden]")).toBeNull();
  });

  it("scrolls the closed game's entry just into view at once below 1200 px when it would be off screen once the sheet has gone", () => {
    const { scrollIntoView } = layOut({ entryTop: window.innerHeight + 10 });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    stubMedia(SHEET_QUERY);
    renderBrowser();
    opening.record({ source: "view", focused: null });
    openGame("13-catan");

    openGame(null);

    // The entry, 200 px tall, ends 210 px below the window.
    expect(scrollTo).toHaveBeenCalledWith({
      top: window.scrollY + 210,
      behavior: "instant",
    });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it.each([
    { where: "where it shows", entryTop: 100 },
    { where: "under where the sheet was", entryTop: window.innerHeight - 250 },
  ])(
    "keeps the visitor's place below 1200 px when the closed game's entry is $where",
    ({ entryTop }) => {
      layOut({ entryTop });
      const scrollTo = vi
        .spyOn(window, "scrollTo")
        .mockImplementation(() => {});
      stubMedia(SHEET_QUERY);
      renderBrowser();
      opening.record({ source: "view", focused: null });
      openGame("13-catan");

      openGame(null);

      expect(scrollTo).not.toHaveBeenCalled();
    }
  );

  it.each([
    { width: "beside the collection", sheet: null, entryTop: 300 },
    {
      width: "below 1200 px, above the sheet",
      sheet: SHEET_QUERY,
      entryTop: 50,
    },
  ])(
    "leaves a game loaded directly $width where it is when its entry is wholly in view",
    ({ sheet, entryTop }) => {
      layOut({ entryTop });
      stubMedia(sheet);
      const scrollTo = vi
        .spyOn(window, "scrollTo")
        .mockImplementation(() => {});
      window.history.replaceState(null, "", "/u/Alice/g/13-catan");
      navigation.params = { gId: "13-catan" };
      act(() => {
        root.render(browser());
      });

      expect(scrollTo).not.toHaveBeenCalled();
    }
  );

  it("centres a game loaded directly below 1200 px when the sheet covers its entry", () => {
    layOut({ entryTop: 400 });
    stubMedia(SHEET_QUERY);
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    window.history.replaceState(null, "", "/u/Alice/g/13-catan");
    navigation.params = { gId: "13-catan" };
    act(() => {
      root.render(browser());
    });

    expect(scrollTo).toHaveBeenCalled();
  });

  it("centres a game loaded directly below 1200 px in what the sheet, at its middle height, leaves of the window above it", () => {
    layOut({ entryTop: 1000 });
    stubMedia(SHEET_QUERY);
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    window.history.replaceState(null, "", "/u/Alice/g/13-catan");
    navigation.params = { gId: "13-catan" };
    act(() => {
      root.render(browser());
    });

    expect(scrollTo).toHaveBeenCalledWith({
      top: 1000 + 100 - (window.innerHeight * 0.4) / 2,
      behavior: "instant",
    });
  });

  it("checks the device for 3D with a game open below 1200 px, where the collection shows under the sheet", () => {
    stubMedia(SHEET_QUERY);
    const inspectDevice = vi.fn(() => null);
    const store = new BoxViewStore({ storage: () => null, inspectDevice });
    navigation.params = { gId: "13-catan" };
    window.history.replaceState(null, "", "/u/Alice/g/13-catan");
    act(() => {
      root.render(
        <CollectionBoxViewStoreContext value={store}>
          <GameOpeningContext value={opening}>
            <CollectionBrowser
              username="Alice"
              shelves={SHELVES}
              items={ITEMS}
              tags={[]}
            >
              <p>Updated just now</p>
            </CollectionBrowser>
          </GameOpeningContext>
        </CollectionBoxViewStoreContext>
      );
    });

    expect(inspectDevice).toHaveBeenCalled();
  });

  it("scrolls nothing for a game opened from the view", () => {
    const { scrollIntoView } = layOut();
    renderBrowser();
    opening.record({ source: "view", focused: entryLink(13) });

    openGame("13-catan");

    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("scrolls the next game's entry into view smoothly only when it is off screen", () => {
    const { scrollIntoView } = layOut({ entryTop: 100 });
    stubMedia(null);
    renderBrowser();
    opening.record({ source: "pane", focused: null });
    openGame("13-catan");
    expect(scrollIntoView).not.toHaveBeenCalled();

    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
      () => new DOMRect(0, window.innerHeight + 10, 300, 200)
    );
    openGame("3-brass");

    expect(scrollIntoView).toHaveBeenCalledWith({
      block: "nearest",
      behavior: "smooth",
    });
  });

  it("scrolls the next game's entry at once where reduced motion is asked for", () => {
    const { scrollIntoView } = layOut({ entryTop: -500 });
    stubMedia("(prefers-reduced-motion: reduce)");
    renderBrowser();
    opening.record({ source: "pane", focused: null });

    openGame("13-catan");

    expect(scrollIntoView).toHaveBeenCalledWith({
      block: "nearest",
      behavior: "instant",
    });
  });

  it("puts focus back on the closed game's entry", () => {
    layOut();
    openGame("13-catan");

    openGame(null);

    expect(document.activeElement).toBe(entryLink(13));
  });

  it("puts focus on the view when the closed game's entry is not shown", () => {
    layOut();
    const wishlist = query({ shelves: ["wishlist"] });
    openGame("13-catan", { initialQuery: wishlist });

    openGame(null, { initialQuery: wishlist });

    expect(document.activeElement).toBe(
      container.querySelector("#collection-view")
    );
  });

  it("leaves focus that the visitor put elsewhere when the game closes", () => {
    layOut();
    openGame("13-catan");
    const search = labelled("Search names and tags");
    act(() => {
      search.focus();
    });

    openGame(null);

    expect(document.activeElement).toBe(search);
  });

  it("scrolls nothing below 1200 px when the game closes with focus on a control the visitor uses, its entry off screen", () => {
    layOut({ entryTop: window.innerHeight + 10 });
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    stubMedia(SHEET_QUERY);
    opening.record({ source: "view", focused: null });
    openGame("13-catan");
    const search = labelled("Search names and tags");
    act(() => {
      search.focus();
    });

    openGame(null);

    expect(scrollTo).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(search);
  });
});

describe("CollectionBrowser's rail", () => {
  it("submits nothing: it holds no form, no control of one elsewhere and no hidden field", () => {
    renderBrowser();
    const rail = container.querySelector("search");

    expect(rail?.getAttribute("aria-label")).toBe(
      "Shelves, search and filters"
    );
    expect(
      rail?.querySelectorAll('form, [form], input[type="hidden"]')
    ).toHaveLength(0);
  });

  it("holds the sliders until scripts run", () => {
    const markup = document.createElement("div");
    markup.innerHTML = renderToString(browser({ initialQuery: query() }));
    const disabled = (root: HTMLElement) =>
      [...root.querySelectorAll<HTMLInputElement>('input[type="range"]')].map(
        (thumb) => thumb.disabled
      );
    renderBrowser();

    expect(disabled(markup)).toEqual([true, true]);
    expect(disabled(container)).toEqual([false, false]);
  });
});
