// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  type CollectionQuery,
  DEFAULT_COLLECTION_QUERY,
} from "@/lib/collection/collection-state";
import type { CollectionGame } from "@/lib/collection/collections";

const mocks = vi.hoisted(() => ({
  loadCollectionGame: vi.fn(),
  loadCollectionExpansion: vi.fn(),
}));

vi.mock("@/lib/collection/collections", () => ({
  loadCollectionGame: mocks.loadCollectionGame,
  loadCollectionExpansion: mocks.loadCollectionExpansion,
}));
vi.mock("next/server", () => ({ connection: vi.fn() }));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("not found");
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const { CollectionNav } = await import("./CollectionNav.component");
const { default: styles } = await import("./CollectionNav.module.css");
const { CollectionPager } = await import("./CollectionPager.component");
const { ExpansionNav } = await import("./ExpansionNav.component");

let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.resetAllMocks();
});

function query(overrides: Partial<CollectionQuery> = {}): CollectionQuery {
  return { ...DEFAULT_COLLECTION_QUERY, ...overrides };
}

function routeProps(search: Record<string, string | string[]>) {
  return {
    params: Promise.resolve({ uId: "alice", gId: "3-brass" }),
    searchParams: Promise.resolve(search),
  };
}

/** The nav and the pager, in the order the page lays them out around the game. */
async function render(search: Record<string, string | string[]>) {
  const [nav, pager] = await Promise.all([
    CollectionNav(routeProps(search)),
    CollectionPager(routeProps(search)),
  ]);
  act(() => {
    root.render(
      <>
        {nav}
        {pager}
      </>
    );
  });
}

function navs(): Element[] {
  return [...container.querySelectorAll("nav")];
}

function links(): { text: string; href: string | null }[] {
  return [...container.querySelectorAll("a")].map((link) => ({
    text: link.textContent ?? "",
    href: link.getAttribute("href"),
  }));
}

describe("CollectionNav", () => {
  it("places a base game in the collection's current order, every link carrying its state", async () => {
    const state = query({
      shelves: ["owned", "wishlist"],
      sort: "year",
      direction: "desc",
      view: "grid",
    });
    const entry: CollectionGame = {
      displayName: "Alice",
      query: state,
      flags: {
        owned: true,
        preordered: false,
        wishlist: false,
        wantToBuy: false,
        wantToPlay: false,
        wantInTrade: false,
        forTrade: false,
        previouslyOwned: false,
      },
      badges: [{ kind: "owned", label: "Owned" }],
      position: 2,
      itemCount: 4,
      previous: { bggId: 40, name: "Dune", year: 2000 },
      next: { bggId: 2, name: "Azul", year: 2000 },
    };
    mocks.loadCollectionGame.mockResolvedValue(entry);

    await render({
      shelf: ["wishlist", "owned"],
      sort: "year",
      dir: "desc",
      view: "grid",
    });

    expect(mocks.loadCollectionGame).toHaveBeenCalledWith({
      username: "alice",
      bggId: 3,
      query: state,
    });
    const search = "?shelf=owned&shelf=wishlist&sort=year&dir=desc&view=grid";
    expect(links()).toEqual([
      { text: "Back to Alice’s collection", href: `/u/Alice${search}` },
      { text: "PreviousDune", href: `/u/Alice/g/40-dune${search}` },
      { text: "NextAzul", href: `/u/Alice/g/2-azul${search}` },
    ]);
    expect(container.textContent).toContain("2 of 4 in Owned and Wishlist");
    expect(container.textContent).toContain("Owned");
  });

  it("links on in the state the game was counted in when it fell back to its own shelf", async () => {
    mocks.loadCollectionGame.mockResolvedValue({
      displayName: "Alice",
      query: query({ shelves: ["wishlist"], view: "spine" }),
      badges: [],
      position: 1,
      itemCount: 1,
      previous: null,
      next: null,
    });

    await render({ q: "zzz", view: "spine" });

    // The state those links were written for, which following them compares with the rail's.
    expect(
      container
        .querySelector("[data-linked-state]")
        ?.getAttribute("data-linked-state")
    ).toBe("?q=zzz&view=spine");

    expect(links()).toEqual([
      {
        text: "Back to Alice’s collection",
        href: "/u/Alice?shelf=wishlist&view=spine",
      },
    ]);
    expect(container.textContent).toContain("1 of 1 in Wishlist");
  });

  it("carries a named column back to the collection, so a device that keeps another view still shows the column", async () => {
    const state = query({ view: "column" });
    mocks.loadCollectionGame.mockResolvedValue({
      displayName: "Alice",
      query: state,
      badges: [],
      position: 1,
      itemCount: 2,
      previous: null,
      next: { bggId: 2, name: "Azul", year: 2000 },
    });

    await render({ view: "column" });

    expect(mocks.loadCollectionGame).toHaveBeenCalledWith({
      username: "alice",
      bggId: 3,
      query: state,
    });
    expect(links()).toEqual([
      {
        text: "Back to Alice’s collection",
        href: "/u/Alice?view=column",
      },
      { text: "NextAzul", href: "/u/Alice/g/2-azul?view=column" },
    ]);
  });

  it("keeps only the way back and the badges in the nav above the game, the place in the order and the neighbours in the pager after it", async () => {
    mocks.loadCollectionGame.mockResolvedValue({
      displayName: "Alice",
      query: query(),
      badges: [{ kind: "owned", label: "Owned" }],
      position: 2,
      itemCount: 3,
      previous: { bggId: 40, name: "Dune", year: 2000 },
      next: { bggId: 2, name: "Azul", year: 2000 },
    });

    await render({});

    const [nav, pager] = navs();
    expect(navs()).toHaveLength(2);
    expect(nav?.getAttribute("aria-label")).toBe("Alice's collection");
    expect(nav?.textContent).toBe("Back to Alice’s collectionOwned");
    expect(pager?.getAttribute("aria-label")).toBe("Alice's collection order");
    expect(pager?.textContent).toBe("2 of 3PreviousDuneNextAzul");
  });

  it("draws no pager for a game that is not a base game in the collection", async () => {
    mocks.loadCollectionGame.mockResolvedValue(null);

    await expect(CollectionPager(routeProps({}))).resolves.toBeNull();
    expect(mocks.loadCollectionExpansion).not.toHaveBeenCalled();
  });

  it("holds the badge row's slot in the nav above the game when there are no badges to fill it", async () => {
    mocks.loadCollectionGame.mockResolvedValue({
      displayName: "Alice",
      query: query(),
      badges: [],
      position: 1,
      itemCount: 1,
      previous: null,
      next: null,
    });

    await render({});

    const slot = navs()[0]?.children[1];
    expect(slot?.classList.contains(styles.badgeSlot ?? "")).toBe(true);
    expect(slot?.children).toHaveLength(0);
  });

  it("holds the badge row's slot for a game outside the collection, which has no badges", async () => {
    mocks.loadCollectionExpansion.mockResolvedValue(null);
    const element = await ExpansionNav({
      username: "alice",
      bggId: 3,
      query: query(),
    });
    act(() => {
      root.render(element);
    });

    const slot = navs()[0]?.children[1];
    expect(slot?.classList.contains(styles.badgeSlot ?? "")).toBe(true);
    expect(slot?.children).toHaveLength(0);
  });
});
