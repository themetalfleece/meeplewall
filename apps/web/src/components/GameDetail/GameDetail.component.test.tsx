// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { CollectionShelf, ShelfFlags } from "@meeplewall/db/shelves";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { TagPicks } from "@/components/CollectionSplit/TagPicks";
import { DEFAULT_COLLECTION_QUERY } from "@/lib/collection/collection-state";
import type { GameRelations, RelatedGame } from "@/lib/game/game-relations";
import type { GameView } from "@/lib/game/games";
import type { GameExpansions } from "./GameDetail.types";

const viewer = vi.hoisted(() => {
  const bggIds: number[] = [];
  return { bggIds };
});

vi.mock("@/components/GameBoxViewer/GameBoxViewer.component", () => ({
  GameBoxViewer: ({ bggId }: { bggId: number }) => {
    viewer.bggIds.push(bggId);
    return null;
  },
}));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

/** The query string of the address the page is open at. */
const navigation = vi.hoisted(() => ({ search: "" }));
vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(navigation.search),
  useParams: () => ({}),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const { GameDetail } = await import("./GameDetail.component");
const { TagPicksContext } = await import(
  "@/components/CollectionSplit/CollectionSplit.hooks"
);

const GAME: GameView = {
  bggId: 13,
  name: "CATAN",
  year: 1995,
  description: null,
  players: { min: 3, max: 4 },
  playTime: { min: 60, max: 120 },
  weight: null,
  averageRating: null,
  ratingCount: null,
  rank: null,
  bestPlayers: { summary: null, counts: null },
  categories: [],
  tags: [],
  designers: [],
  artists: [],
  publishers: [],
  images: {
    coverUrl: null,
    thumbUrl: null,
    processedCoverUrl: null,
    originalUrl: null,
    sideColor: null,
    edgeColor: null,
  },
  box: {
    shape: { kind: "box" },
    size: { width: 296, height: 296, depth: 72 },
    sizeEstimated: false,
    front: { kind: "card" },
    frontAspect: 1,
    sideColor: "#2a2a2e",
    edgeColor: "#1a1a1d",
  },
};

const NO_RELATIONS: GameRelations = {
  expansionFor: [],
  expansions: [],
  promos: [],
  reimplements: [],
  reimplementedBy: [],
  integratesWith: [],
};

function related({
  bggId,
  name,
  stored,
}: {
  bggId: number;
  name: string;
  stored: boolean;
}): RelatedGame {
  return { bggId, name, year: stored ? 1997 : null, stored };
}

const SEAFARERS = related({
  bggId: 325,
  name: "Catan: Seafarers",
  stored: true,
});
const FRENEMIES = related({
  bggId: 278,
  name: "Catan: Frenemies Promo",
  stored: false,
});

/** The eight shelf flags with `shelves` set. */
function flagsOn(shelves: CollectionShelf[]): ShelfFlags {
  const flags: ShelfFlags = {
    owned: false,
    preordered: false,
    wishlist: false,
    wantToBuy: false,
    wantToPlay: false,
    wantInTrade: false,
    forTrade: false,
    previouslyOwned: false,
  };
  for (const shelf of shelves) {
    flags[shelf] = true;
  }

  return flags;
}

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
});

function render({
  game = GAME,
  relations = NO_RELATIONS,
  expansions = { source: "bgg" },
  titleId,
  picks = new TagPicks(),
}: {
  game?: GameView;
  relations?: GameRelations;
  expansions?: GameExpansions;
  titleId?: string;
  picks?: TagPicks;
}) {
  act(() => {
    root.render(
      <TagPicksContext value={picks}>
        <GameDetail
          game={game}
          relations={relations}
          expansions={expansions}
          cardShelf={null}
          titleId={titleId}
        />
      </TagPicksContext>
    );
  });
}

function headings(): string[] {
  return [...container.querySelectorAll("h2, h3")].map(
    (heading) => heading.textContent ?? ""
  );
}

/** The list that follows the heading named `name`, as each link's text and address. */
function linksUnder(name: string): { text: string; href: string }[] {
  const heading = [...container.querySelectorAll("h2, h3")].find(
    (candidate) => candidate.textContent === name
  );
  const list = heading?.nextElementSibling;
  if (list === null || list === undefined) {
    throw new Error(`No list follows the heading "${name}"`);
  }

  return [...list.querySelectorAll("a")].map((link) => ({
    text: shownText(link),
    href: link.getAttribute("href") ?? "",
  }));
}

/** A node's text as assistive technology reads it: without what is hidden from it. */
function shownText(node: Node): string {
  if (node instanceof Element && node.getAttribute("aria-hidden") === "true") {
    return "";
  }
  if (node.nodeType === Node.TEXT_NODE) {
    return node.textContent ?? "";
  }

  return [...node.childNodes].map(shownText).join("");
}

describe("GameDetail", () => {
  it("heads the page with the game's title, focusable from script under the id given, as the collection's pane needs it", () => {
    render({ titleId: "game-title-13" });
    const title = container.querySelector("h1");

    expect(title?.id).toBe("game-title-13");
    expect(title?.getAttribute("tabindex")).toBe("-1");
  });

  it("marks the game's title, which a collection's pane brings into view as it opens", () => {
    render({ titleId: "game-title-13" });

    expect(container.querySelector("h1")?.hasAttribute("data-pane-title")).toBe(
      true
    );
  });

  it("gives the title of the game's own page no id and no place in focus order", () => {
    render({});
    const title = container.querySelector("h1");

    expect(title?.hasAttribute("id")).toBe(false);
    expect(title?.hasAttribute("tabindex")).toBe(false);
  });

  it("gives the box viewer the game's BGG id, which its failures are logged with", () => {
    viewer.bggIds.length = 0;
    render({});

    expect(viewer.bggIds.at(-1)).toBe(13);
  });

  it("lists every BGG expansion on the game's own page, with promos in their own group", () => {
    render({
      relations: {
        ...NO_RELATIONS,
        expansions: [SEAFARERS],
        promos: [FRENEMIES],
      },
    });

    expect(headings()).toEqual(["Expansions (2)", "Promos (1)"]);
    expect(linksUnder("Expansions (2)")).toEqual([
      { text: "Catan: Seafarers (1997)", href: "/g/325-catan-seafarers" },
    ]);
    expect(linksUnder("Promos (1)")).toEqual([
      {
        text: "Catan: Frenemies Promo on BGG\u00a0",
        href: "https://boardgamegeek.com/boardgame/278",
      },
    ]);
  });

  it("filters the collection the game is open in by a tag pressed, showing the ones it is filtered by, and links none on the game's own page", () => {
    const game = { ...GAME, tags: [{ id: 2072, name: "Dice Rolling" }] };
    const buttons = () => [
      ...container.querySelectorAll<HTMLElement>("button[aria-pressed]"),
    ];
    render({ game });
    expect(container.textContent).toContain("Dice Rolling");
    expect(buttons()).toEqual([]);

    const picked = vi.fn();
    const picks = new TagPicks();
    picks.listen(picked);
    navigation.search = "tag=2072";
    render({
      game,
      picks,
      expansions: {
        source: "owner",
        username: "Alice",
        query: DEFAULT_COLLECTION_QUERY,
        baseGameIds: [],
        tagIds: [2072],
        items: [],
      },
    });
    const [dice] = buttons();
    expect(dice?.textContent).toBe("Dice Rolling");
    expect(dice?.getAttribute("aria-pressed")).toBe("true");
    act(() => dice?.click());

    expect(picked).toHaveBeenCalledWith(2072);
    // The collection's own word wins over the address, which follows once the server answers.
    act(() => picks.publish([]));
    expect(dice?.getAttribute("aria-pressed")).toBe("false");
    navigation.search = "";
  });

  it("lists the owner's expansions with their badges within a collection, and not every BGG expansion", () => {
    render({
      relations: { ...NO_RELATIONS, expansions: [SEAFARERS] },
      expansions: {
        source: "owner",
        username: "Alice",
        query: DEFAULT_COLLECTION_QUERY,
        baseGameIds: [],
        tagIds: [],
        items: [
          {
            bggId: 926,
            name: "Catan: Cities & Knights",
            year: 1998,
            thumbUrl: null,
            flags: flagsOn(["owned"]),
            badges: [
              { kind: "owned", label: "Owned" },
              { kind: "rating", label: "Rated 9" },
            ],
          },
        ],
      },
    });

    expect(headings()).toEqual(["Expansions in this collection"]);
    expect(linksUnder("Expansions in this collection")).toEqual([
      {
        text: "Catan: Cities & Knights (1998)OwnedRated 9",
        href: "/u/Alice/g/926-catan-cities-knights",
      },
    ]);
  });

  it("draws an owner's expansion with no image as its title card in the colour of the first chosen shelf it sits on, hidden from assistive technology", () => {
    render({
      relations: { ...NO_RELATIONS, expansions: [SEAFARERS] },
      expansions: {
        source: "owner",
        username: "Alice",
        query: { ...DEFAULT_COLLECTION_QUERY, shelves: ["wishlist"] },
        baseGameIds: [],
        tagIds: [],
        items: [
          {
            bggId: 926,
            name: "Catan: Cities & Knights",
            year: 1998,
            thumbUrl: null,
            flags: flagsOn(["owned", "wishlist"]),
            badges: [{ kind: "wishlist", label: "Wishlist" }],
          },
        ],
      },
    });

    const link = container.querySelector(
      'a[href="/u/Alice/g/926-catan-cities-knights?shelf=wishlist"]'
    );
    const card = link?.querySelector('[aria-hidden="true"]');
    expect(card?.textContent).toBe("Catan: Cities & Knights1998");
    expect(card instanceof HTMLElement ? card.style.background : "").toBe(
      "var(--ds-shelf-wishlist)"
    );
    expect(link?.querySelector("img")).toBeNull();
  });

  it("keeps the space before a bracketed year or count in the text before it, so accessible names keep it", () => {
    render({
      relations: { ...NO_RELATIONS, expansions: [SEAFARERS] },
    });
    const title = container.querySelector("h1");
    const expansionsHeading = container.querySelector("h2");
    const expansionLink = container.querySelector(
      'a[href="/g/325-catan-seafarers"]'
    );

    // Chrome leaves a whitespace-only text node at an inline boundary out of the name.
    expect(title?.firstChild?.nodeValue).toBe("CATAN ");
    expect(expansionsHeading?.firstChild?.nodeValue).toBe("Expansions ");
    expect(expansionLink?.firstChild?.nodeValue).toBe("Catan: Seafarers ");
  });

  it("keeps the collection's state the game was opened in on the links to the owner's expansions", () => {
    render({
      expansions: {
        source: "owner",
        username: "Alice",
        query: {
          ...DEFAULT_COLLECTION_QUERY,
          shelves: ["owned", "wishlist"],
          sort: "year",
        },
        baseGameIds: [],
        tagIds: [],
        items: [
          {
            bggId: 926,
            name: "Catan: Cities & Knights",
            year: null,
            thumbUrl: null,
            flags: flagsOn(["owned"]),
            badges: [],
          },
        ],
      },
    });

    expect(linksUnder("Expansions in this collection")).toEqual([
      {
        text: "Catan: Cities & Knights",
        href: "/u/Alice/g/926-catan-cities-knights?shelf=owned&shelf=wishlist&sort=year",
      },
    ]);
  });

  it("links an expansion to the base games it is for", () => {
    render({
      game: {
        ...GAME,
        bggId: 926,
        name: "Cities & Knights",
      },
      relations: {
        ...NO_RELATIONS,
        expansionFor: [
          related({ bggId: 13, name: "CATAN", stored: true }),
          related({ bggId: 5, name: "Catan 3D", stored: false }),
        ],
      },
    });

    expect(linksUnder("Expansion for")).toEqual([
      { text: "CATAN (1997)", href: "/g/13-catan" },
      {
        text: "Catan 3D on BGG\u00a0",
        href: "https://boardgamegeek.com/boardgame/5",
      },
    ]);
  });

  it("lists an expansion's base games under its credits, so they move none of the facts as they arrive", () => {
    render({
      game: { ...GAME, bggId: 926, name: "Cities & Knights" },
      relations: {
        ...NO_RELATIONS,
        expansionFor: [related({ bggId: 13, name: "CATAN", stored: true })],
      },
    });

    const terms = [...container.querySelectorAll("dt")];
    const heading = [...container.querySelectorAll("h2")].find(
      (element) => element.textContent === "Expansion for"
    );
    expect(terms.length).toBeGreaterThan(0);
    for (const term of terms) {
      expect(
        heading === undefined
          ? 0
          : term.compareDocumentPosition(heading) &
              Node.DOCUMENT_POSITION_FOLLOWING
      ).not.toBe(0);
    }
  });

  it("opens a base game the owner has within the collection, in the same state, and any other on its own page or BGG", () => {
    render({
      game: { ...GAME, bggId: 926, name: "Cities & Knights" },
      relations: {
        ...NO_RELATIONS,
        expansionFor: [
          related({ bggId: 13, name: "CATAN", stored: true }),
          related({ bggId: 7, name: "Catan Junior", stored: true }),
          related({ bggId: 5, name: "Catan 3D", stored: false }),
        ],
      },
      expansions: {
        source: "owner",
        username: "Alice",
        query: {
          ...DEFAULT_COLLECTION_QUERY,
          shelves: ["owned", "wishlist"],
          sort: "year",
        },
        baseGameIds: [13],
        tagIds: [],
        items: [],
      },
    });

    expect(linksUnder("Expansion for")).toEqual([
      {
        text: "CATAN (1997)",
        href: "/u/Alice/g/13-catan?shelf=owned&shelf=wishlist&sort=year",
      },
      { text: "Catan Junior (1997)", href: "/g/7-catan-junior" },
      {
        text: "Catan 3D on BGG\u00a0",
        href: "https://boardgamegeek.com/boardgame/5",
      },
    ]);
  });

  it("lists the games it reimplements, is reimplemented by and integrates with", () => {
    render({
      relations: {
        ...NO_RELATIONS,
        reimplements: [related({ bggId: 1, name: "Older", stored: false })],
        reimplementedBy: [related({ bggId: 2, name: "Newer", stored: true })],
        integratesWith: [related({ bggId: 3, name: "Sibling", stored: false })],
      },
    });

    expect(headings()).toEqual([
      "Reimplements",
      "Reimplemented by",
      "Integrates with",
    ]);
    expect(linksUnder("Reimplemented by")).toEqual([
      { text: "Newer (1997)", href: "/g/2-newer" },
    ]);
  });

  it("shows the credits, each behind 'and N more' past its limit", () => {
    render({
      game: {
        ...GAME,
        designers: [{ id: 11, name: "Klaus Teuber" }],
        publishers: [
          { id: 37, name: "KOSMOS" },
          { id: 2456, name: "Catan Studio" },
        ],
      },
    });

    const terms = [...container.querySelectorAll("dt")].map(
      (term) => term.textContent
    );
    expect(terms).toContain("Designer");
    expect(terms).toContain("Publishers");
    expect(container.querySelector("button")?.textContent).toBe("and 1 more");
  });

  it("leaves the credits out beside a collection, and links to the game's own page there alone", () => {
    const game = {
      ...GAME,
      designers: [{ id: 11, name: "Klaus Teuber" }],
      publishers: [{ id: 37, name: "KOSMOS" }],
    };
    function sourceLinks() {
      return [...container.querySelectorAll("a")]
        .filter((link) => link.textContent?.startsWith("View on"))
        .map((link) => [link.textContent, link.getAttribute("href")]);
    }
    const onBgg = [
      "View on BoardGameGeek",
      "https://boardgamegeek.com/boardgame/13",
    ];

    render({
      game,
      expansions: {
        source: "owner",
        username: "Alice",
        query: DEFAULT_COLLECTION_QUERY,
        baseGameIds: [],
        tagIds: [],
        items: [],
      },
    });
    expect(container.textContent).not.toContain("Klaus Teuber");
    expect(container.textContent).not.toContain("KOSMOS");
    expect(sourceLinks()).toEqual([
      ["View on Meeplewall", "/g/13-catan"],
      onBgg,
    ]);

    render({ game });
    expect(container.textContent).toContain("Klaus Teuber");
    expect(sourceLinks()).toEqual([onBgg]);
  });

  it("lays the description out as BGG wrote it: its paragraphs, line breaks and lists", () => {
    render({
      game: {
        ...GAME,
        description:
          "Trade and build.\nSettle the island.\n\nContents:\n• 19 tiles\n• 95 cards\n\n1. Roll\n2. Trade",
      },
    });

    const description = container.querySelector("article p")?.parentElement;
    expect(
      [...(description?.children ?? [])].map((block) => block.outerHTML)
    ).toEqual([
      "<p>Trade and build.<br>Settle the island.</p>",
      "<p>Contents:</p>",
      "<ul><li>19 tiles</li><li>95 cards</li></ul>",
      '<ol><li value="1">Roll</li><li value="2">Trade</li></ol>',
    ]);
  });

  it("shows markup in the description as text, never as HTML", () => {
    render({
      game: {
        ...GAME,
        description: '<img src="x" onerror="alert(1)">\n• <b>bold</b>',
      },
    });

    expect(container.querySelector("article img")).toBeNull();
    expect(container.querySelector("article b")).toBeNull();
    expect(container.querySelector("article p")?.textContent).toBe(
      '<img src="x" onerror="alert(1)">'
    );
    expect(container.querySelector("article li")?.textContent).toBe(
      "<b>bold</b>"
    );
  });

  it("shows no description for one of blank lines alone", () => {
    render({ game: { ...GAME, description: " \n\n " } });

    expect(container.querySelector("article p")).toBeNull();
  });

  it("shows no lists for a game with no links, credits or expansions", () => {
    render({
      expansions: {
        source: "owner",
        username: "Alice",
        query: DEFAULT_COLLECTION_QUERY,
        baseGameIds: [],
        tagIds: [],
        items: [],
      },
    });

    expect(headings()).toEqual([]);
    expect(container.querySelector("button")).toBeNull();
  });
});
