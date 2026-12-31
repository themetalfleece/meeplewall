// @vitest-environment jsdom

import { Activity, act, type ComponentProps } from "react";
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
import type { CollectionBox } from "@/lib/collection/collection-box";
import {
  type CollectionQuery,
  type CollectionView as CollectionViewName,
  DEFAULT_COLLECTION_QUERY,
  selectCollectionEntries,
} from "@/lib/collection/collection-state";
import type {
  BaseGameCard,
  CollectionCard,
  ExpansionCard,
} from "@/lib/collection/collections";

vi.mock("next/link", () => ({
  default: ({ children, ...attributes }: ComponentProps<"a">) => (
    <a {...attributes}>{children}</a>
  ),
}));

// A wall that has drawn every slot's box, for a case that sets `wall.isDrawn`.
const wall = vi.hoisted(() => ({ isDrawn: false }));

vi.mock(
  "@/components/CollectionWall/CollectionWall.hooks",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("@/components/CollectionWall/CollectionWall.hooks")
      >();
    return {
      ...actual,
      useWallSlot: (
        options: Parameters<typeof actual.useWallSlot>[0]
      ): ReturnType<typeof actual.useWallSlot> => {
        const slot = actual.useWallSlot(options);
        return wall.isDrawn ? { ...slot, isDrawn: true } : slot;
      },
    };
  }
);

const { CollectionView } = await import("./CollectionView.component");
const { COVER_WAIT_MS } = await import(
  "@/components/GameBoxViewer/GameBoxViewer.constants"
);
const { viewScaleOf } = await import("./CollectionViews.data");
const { FIRST_NEAR_COUNT } = await import("./CollectionViews.constants");
const { default: styles } = await import("./CollectionViews.module.css");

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

function box(overrides: Partial<CollectionBox> = {}): CollectionBox {
  return {
    front: { kind: "card" },
    model: {
      shape: { kind: "box" },
      size: { width: 265, height: 265, depth: 70 },
      coverAspect: undefined,
      sideColor: "#2a2a2e",
      edgeColor: "#1a1a1d",
    },
    frontWidthMm: 296,
    frontHeightMm: 296,
    spineWidthMm: 72,
    spineHeightMm: 296,
    ...overrides,
  };
}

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
    box: box(),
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
 * Alice's collection: CATAN owned with a processed cover and two expansions (one rated), Azul
 * owned and waiting for its cover, a tube owned with no cover, and Dune previously owned with a
 * wishlisted expansion, which makes Dune a context entry on Owned and Wishlist.
 */
const ITEMS: CollectionCard[] = [
  card({
    bggId: 13,
    name: "CATAN",
    year: 1995,
    flags: { ...NO_FLAGS, owned: true },
    badges: [
      { kind: "owned", label: "Owned" },
      { kind: "rating", label: "Rated 8" },
    ],
    box: box({
      front: {
        kind: "cover",
        url: "https://cdn.example.com/covers/13.webp",
        srcSet:
          "https://cdn.example.com/covers/13.thumb.webp 320w, https://cdn.example.com/covers/13.webp 1024w",
      },
    }),
  }),
  card({
    bggId: 2,
    name: "Azul",
    year: 2017,
    flags: { ...NO_FLAGS, owned: true },
    badges: [{ kind: "owned", label: "Owned" }],
    box: box({
      front: { kind: "pending" },
      frontWidthMm: 148,
      frontHeightMm: 148,
      spineWidthMm: 37,
      spineHeightMm: 148,
    }),
  }),
  card({
    bggId: 5,
    name: "Tube Game",
    flags: { ...NO_FLAGS, owned: true },
    badges: [{ kind: "owned", label: "Owned" }],
    box: box({
      model: {
        ...box().model,
        shape: { kind: "tube", diameter: 80, height: 300 },
      },
      frontWidthMm: 80,
      frontHeightMm: 300,
      spineWidthMm: 80,
      spineHeightMm: 300,
    }),
  }),
  card({
    bggId: 40,
    name: "Dune",
    year: 2019,
    flags: { ...NO_FLAGS, previouslyOwned: true },
    badges: [
      { kind: "previouslyOwned", label: "Previously owned" },
      { kind: "rating", label: "Rated 7" },
    ],
  }),
  expansion({
    bggId: 926,
    name: "Catan: Seafarers",
    baseGameIds: [13],
    flags: { ...NO_FLAGS, owned: true },
    badges: [
      { kind: "owned", label: "Owned" },
      { kind: "rating", label: "Rated 9" },
    ],
  }),
  expansion({
    bggId: 927,
    name: "Catan: Cities & Knights",
    baseGameIds: [13],
    flags: { ...NO_FLAGS, owned: true },
    badges: [{ kind: "owned", label: "Owned" }],
  }),
  expansion({
    bggId: 41,
    name: "Dune: Immortality",
    baseGameIds: [40],
    flags: { ...NO_FLAGS, wishlist: true },
    badges: [{ kind: "wishlist", label: "Wishlist" }],
  }),
];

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
  vi.restoreAllMocks();
});

function query(overrides: Partial<CollectionQuery> = {}): CollectionQuery {
  return {
    ...DEFAULT_COLLECTION_QUERY,
    shelves: ["owned", "wishlist"],
    ...overrides,
  };
}

/**
 * Renders the view `view` names; null is a bare address, drawn as the column. `openGameId` is the
 * game open beside the collection.
 */
function render(
  view: CollectionViewName | null,
  {
    items = ITEMS,
    openGameId = null,
    mode = "visible",
    state = {},
  }: {
    items?: CollectionCard[];
    openGameId?: number | null;
    /** Whether the router shows the page or keeps it hidden. */
    mode?: "visible" | "hidden";
    /** What the query names beside the view and the shelves. */
    state?: Partial<CollectionQuery>;
  } = {}
) {
  const shown = query({ view, ...state });
  act(() => {
    root.render(
      <Activity mode={mode}>
        <CollectionView
          username="Alice"
          query={shown}
          entries={selectCollectionEntries({
            tags: [],
            records: items,
            query: shown,
          })}
          scale={viewScaleOf(items)}
          openGameId={openGameId}
        />
      </Activity>
    );
  });
}

function entries(): HTMLElement[] {
  const list = container.querySelector('ul[aria-label="Games"]');
  return [...(list?.children ?? [])].filter(
    (child) => child instanceof HTMLElement
  );
}

function entry(name: string): HTMLElement {
  const found = entries().find((candidate) =>
    candidate.textContent?.includes(name)
  );
  if (found === undefined) {
    throw new Error(`No entry for ${name}`);
  }

  return found;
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

/** The links a keyboard reaches in an entry, outside its expansion list, with their text. */
function gameLinks(element: HTMLElement): { text: string; href: string }[] {
  return [...element.querySelectorAll("a")]
    .filter(
      (link) =>
        link.tabIndex !== -1 &&
        link.closest('[aria-label^="Expansions of"]') === null
    )
    .map((link) => ({
      text: link.getAttribute("aria-label") ?? shownText(link),
      href: link.getAttribute("href") ?? "",
    }));
}

function expansionsOf(name: string): { text: string; href: string }[] {
  const list = container.querySelector(`[aria-label="Expansions of ${name}"]`);
  return [...(list?.querySelectorAll(":scope > li") ?? [])].map((item) => ({
    text: item.textContent ?? "",
    href: item.querySelector("a")?.getAttribute("href") ?? "",
  }));
}

function wears(element: Element | null | undefined, name: string): boolean {
  const className = styles[name];
  return (
    className !== undefined && element?.classList.contains(className) === true
  );
}

/** The words of `text`, lower case, without punctuation. */
function wordsOf(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word !== "");
}

const STATE = "?shelf=owned&shelf=wishlist";
const GRID = `${STATE}&view=grid`;
const SPINE = `${STATE}&view=spine`;

describe("CollectionView's column", () => {
  it("lists the games in the state's order, each named by a link to its page in that state", () => {
    render(null);

    expect(entries().map((item) => gameLinks(item))).toEqual([
      [{ text: "Azul", href: `/u/Alice/g/2-azul${STATE}` }],
      [{ text: "CATAN", href: `/u/Alice/g/13-catan${STATE}` }],
      [{ text: "Dune", href: `/u/Alice/g/40-dune${STATE}` }],
      [{ text: "Tube Game", href: `/u/Alice/g/5-tube-game${STATE}` }],
    ]);
  });

  it.each([
    ["column", null, STATE],
    ["grid", "grid", GRID],
  ] as const)(
    "makes the whole card one link in the %s, its name's, and no other",
    (_name, view, state) => {
      render(view);
      const links = [...entry("CATAN").querySelectorAll("a")];

      expect(links.map((link) => link.getAttribute("href"))).toEqual([
        `/u/Alice/g/13-catan${state}`,
      ]);
      expect(wears(links[0], "cardLink")).toBe(true);
      expect(wears(entry("CATAN"), "cardEntry")).toBe(true);
    }
  );

  it("draws every box at the scale that fits the collection's widest front to the slot", () => {
    render(null);
    const front = (name: string) =>
      entry(name).querySelector<HTMLElement>(`.${styles.front}`);

    expect(front("CATAN")?.style.width).toBe(
      "calc(var(--column-box-inline-size) * 1)"
    );
    expect(front("Azul")?.style.width).toBe(
      "calc(var(--column-box-inline-size) * 0.5)"
    );
  });

  it("lists a base game's expansions beside its box by name, not linked, with no badge repeated from its own", () => {
    render(null);

    expect(expansionsOf("CATAN")).toEqual([
      {
        text: "Catan: Cities & Knights",
        href: "",
      },
      {
        text: "Catan: Seafarers",
        href: "",
      },
    ]);
    expect(
      entry("Azul").querySelector('[aria-label^="Expansions"]')
    ).toBeNull();
  });

  it("outlines a context entry and says which chosen shelves it is not on, in place of its shelf badges", () => {
    render(null);
    const dune = entry("Dune");

    expect(wears(dune.querySelector(`.${styles.front}`), "context")).toBe(true);
    expect(
      wears(entry("CATAN").querySelector(`.${styles.front}`), "context")
    ).toBe(false);
    expect(dune.textContent).toContain("Not on Owned or Wishlist");
    expect(dune.textContent).not.toContain("Previously owned");
    expect(dune.textContent).toContain("Rated 7");
    expect(expansionsOf("Dune")).toEqual([
      {
        text: "Dune: ImmortalityWishlist",
        href: "",
      },
    ]);
  });

  it("shows a processed cover with its thumbnail, the placeholder for a pending one, and the title card for none", () => {
    render(null);
    const catan = entry("CATAN").querySelector("img");
    const azul = entry("Azul").querySelector("img");

    expect(catan?.getAttribute("src")).toBe(
      "https://cdn.example.com/covers/13.webp"
    );
    expect(catan?.getAttribute("srcset")).toBe(
      "https://cdn.example.com/covers/13.thumb.webp 320w, https://cdn.example.com/covers/13.webp 1024w"
    );
    expect(catan?.getAttribute("alt")).toBe("");
    expect(azul?.getAttribute("src")).toBe("/placeholder-cover.png");
    expect(azul?.hasAttribute("srcset")).toBe(false);
    expect(entry("Dune").querySelector("img")).toBeNull();
    expect(
      entry("Dune").querySelector<HTMLElement>("[data-box-slot] div")?.style
        .background
    ).toBe("var(--ds-accent)");
  });

  it.each(["column", "grid"] as const)(
    "marks the front each entry shows in the %s view, a cover, its placeholder or a title card, as one a box travels from",
    (view) => {
      render(view);

      const slots = entries().map(
        (item) => item.querySelectorAll("[data-box-slot]").length
      );
      expect(slots.length).toBeGreaterThan(0);
      expect(slots.every((count) => count === 1)).toBe(true);
      expect(entry("Dune").querySelector("[data-box-slot] img")).toBeNull();
      expect(container.querySelector("[data-box-drawn]")).toBeNull();
    }
  );

  it.each(["column", "grid"] as const)(
    "marks each front the 3D wall draws its box over in the %s view",
    (view) => {
      wall.isDrawn = true;
      try {
        render(view);

        const slots = [...container.querySelectorAll("[data-box-slot]")];
        expect(slots.length).toBeGreaterThan(0);
        expect(slots.every((slot) => slot.hasAttribute("data-box-drawn"))).toBe(
          true
        );
      } finally {
        wall.isDrawn = false;
      }
    }
  );

  it("settles a cover still pending after the wait on the title card, as the game page does", () => {
    vi.useFakeTimers();
    try {
      render(null);
      expect(entry("Azul").querySelector("img")?.getAttribute("src")).toBe(
        "/placeholder-cover.png"
      );

      act(() => {
        vi.advanceTimersByTime(COVER_WAIT_MS - 1);
      });
      expect(entry("Azul").querySelector("img")).not.toBeNull();

      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(entry("Azul").querySelector("img")).toBeNull();
      expect(entry("Azul").textContent).toContain("Azul2017");
      expect(entry("CATAN").querySelector("img")).not.toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("loads the first three covers at once and first, and the rest lazily", () => {
    const covered = ["Alpha", "Bravo", "Charlie", "Delta"].map((name, index) =>
      card({
        bggId: 100 + index,
        name,
        flags: { ...NO_FLAGS, owned: true },
        box: box({
          front: {
            kind: "cover",
            url: `https://cdn.example.com/covers/${index}.webp`,
            srcSet: undefined,
          },
        }),
      })
    );
    render(null, { items: covered });

    expect(
      [...container.querySelectorAll("img")].map((image) => [
        image.getAttribute("loading"),
        image.getAttribute("fetchpriority"),
      ])
    ).toEqual([
      ["eager", "high"],
      ["eager", "high"],
      ["eager", "high"],
      ["lazy", null],
    ]);
  });

  it("loads every cover lazily while a game is open, beside the view or over it", () => {
    const covered = ["Alpha", "Bravo"].map((name, index) =>
      card({
        bggId: 100 + index,
        name,
        flags: { ...NO_FLAGS, owned: true },
        box: box({
          front: {
            kind: "cover",
            url: `https://cdn.example.com/covers/${index}.webp`,
            srcSet: undefined,
          },
        }),
      })
    );
    render(null, { items: covered, openGameId: 101 });

    expect(
      [...container.querySelectorAll("img")].map((image) =>
        image.getAttribute("loading")
      )
    ).toEqual(["lazy", "lazy"]);
  });

  it("draws the title card in place of a cover that fails to load", () => {
    render(null);
    const cover = entry("CATAN").querySelector("img");

    act(() => {
      cover?.dispatchEvent(new Event("error"));
    });

    expect(entry("CATAN").querySelector("img")).toBeNull();
    expect(entry("CATAN").textContent).toContain("CATAN1995");
  });
});

describe("CollectionView's grid", () => {
  it("lists the same games in the same order, each card one link to its page", () => {
    render("grid");

    expect(entries().map((item) => gameLinks(item))).toEqual([
      [{ text: "Azul", href: `/u/Alice/g/2-azul${GRID}` }],
      [{ text: "CATAN", href: `/u/Alice/g/13-catan${GRID}` }],
      [{ text: "Dune", href: `/u/Alice/g/40-dune${GRID}` }],
      [{ text: "Tube Game", href: `/u/Alice/g/5-tube-game${GRID}` }],
    ]);
    expect(wears(entries()[0], "gridEntry")).toBe(true);
  });

  it("fits the collection's longest front side to a cell, the others in proportion", () => {
    render("grid");

    expect(
      entry("Azul").querySelector<HTMLElement>(`.${styles.front}`)?.style.width
    ).toBe("49.3333cqi");
  });

  it("lists the expansions under the cover by name, not linked, and outlines a context entry with its line", () => {
    render("grid");

    expect(expansionsOf("CATAN")).toEqual([
      { text: "Catan: Cities & Knights", href: "" },
      { text: "Catan: Seafarers", href: "" },
    ]);
    expect(
      wears(entry("Dune").querySelector(`.${styles.front}`), "context")
    ).toBe(true);
    expect(entry("Dune").textContent).toContain("Not on Owned or Wishlist");
  });
});

/** Opens CATAN's expansion list from its count, with focus on the count. */
function openCatanExpansions(): {
  count: HTMLButtonElement;
  panel: Element | null;
} {
  const count = entry("CATAN").querySelector("button");
  if (count === null) {
    throw new Error("No expansion count");
  }
  act(() => {
    count.focus();
    count.click();
  });

  return {
    count,
    panel: container.querySelector(
      `#${CSS.escape(count.getAttribute("aria-controls") ?? "")}`
    ),
  };
}

describe("CollectionView's spine view", () => {
  it("stands the same games in the same order, each spine a link named by the game", () => {
    render("spine");

    expect(entries().map((item) => gameLinks(item))).toEqual([
      [{ text: "Azul (2017), Owned", href: `/u/Alice/g/2-azul${SPINE}` }],
      [{ text: "CATAN (1995), Owned", href: `/u/Alice/g/13-catan${SPINE}` }],
      [
        {
          text: "Dune (2019), Not on Owned or Wishlist",
          href: `/u/Alice/g/40-dune${SPINE}`,
        },
      ],
      [
        {
          text: "Tube Game, Owned",
          href: `/u/Alice/g/5-tube-game${SPINE}`,
        },
      ],
    ]);
  });

  it("writes the year after the name along the spine in a span of its own, so a long name gives way first", () => {
    render("spine");
    const title = entry("CATAN").querySelector(`.${styles.spineTitle}`);

    expect(title?.querySelector(`.${styles.spineName}`)?.textContent).toBe(
      "CATAN"
    );
    expect(
      title?.querySelector(`.${styles.spineName} .${styles.spineYear}`)
    ).toBeNull();
    expect(title?.querySelector(`.${styles.spineYear}`)?.textContent).toBe(
      "(1995)"
    );
  });

  it("starts each spine's name with the words it shows, spaced by shown text, so a voice command naming them reaches it", () => {
    render("spine");
    const spines = [
      ...container.querySelectorAll<HTMLElement>(`a.${styles.spine}`),
    ];

    expect(spines.length).toBeGreaterThan(0);
    for (const spine of spines) {
      const shown = wordsOf(spine.textContent ?? "");
      const name = wordsOf(spine.getAttribute("aria-label") ?? "");
      expect(shown.length).toBeGreaterThan(0);
      expect(name.slice(0, shown.length)).toEqual(shown);
    }
  });

  it("sets a spine's name on a plate of its shelf's colour, which stays once the 3D wall draws the spine and the slot's own colour goes", () => {
    wall.isDrawn = true;
    try {
      render("spine");
      const spine = (name: string) =>
        entry(name).querySelector<HTMLElement>(`a.${styles.spine}`);
      const plate = (name: string) =>
        spine(name)?.querySelector<HTMLElement>(`.${styles.spineText}`);

      expect(spine("CATAN")?.style.background).toBe("");
      expect(plate("CATAN")?.style.background).toBe("var(--ds-shelf-owned)");
      expect(spine("CATAN")?.style.color).toBe("var(--ds-on-shelf-owned)");
      expect(plate("Dune")?.style.background).toBe("var(--ds-accent)");
    } finally {
      wall.isDrawn = false;
    }
  });

  it("names a spine's shelves in its link, and shows them under it only while several shelves are chosen", () => {
    render("spine");
    const shelvesUnder = (name: string) =>
      entry(name).querySelector(`.${styles.spineShelves}`)?.textContent;

    expect(shelvesUnder("CATAN")).toBe("Owned");
    expect(shelvesUnder("Dune")).toBe("\u00a0");

    const owned = query({ view: "spine", shelves: ["owned"] });
    act(() => {
      root.render(
        <CollectionView
          username="Alice"
          query={owned}
          entries={selectCollectionEntries({
            tags: [],
            records: ITEMS,
            query: owned,
          })}
          scale={viewScaleOf(ITEMS)}
          openGameId={null}
        />
      );
    });

    expect(entry("CATAN").querySelector(`.${styles.spineShelves}`)).toBeNull();
    expect(entry("CATAN").querySelector("a")?.getAttribute("aria-label")).toBe(
      "CATAN (1995), Owned"
    );
  });

  it("draws a box's spine at 1 px for every 0.5 mm, in its first chosen shelf's colour, a context entry coral and outlined", () => {
    render("spine");
    const spine = (name: string) =>
      entry(name).querySelector<HTMLElement>(`a.${styles.spine}`);

    expect(spine("CATAN")?.style.width).toBe("144px");
    expect(spine("CATAN")?.style.background).toBe("var(--ds-shelf-owned)");
    expect(spine("Dune")?.style.background).toBe("var(--ds-accent)");
    expect(wears(spine("Dune"), "context")).toBe(true);
    expect(entry("CATAN").querySelector("img")).toBeNull();
  });

  it("marks no front in the spine view, so no box travels from a spine", () => {
    render("spine");

    expect(container.querySelector("[data-box-slot]")).toBeNull();
  });

  it("stands a tube spine out as a box of its size, with its name along it and no image", () => {
    render("spine");
    const tube = entry("Tube Game").querySelector<HTMLElement>("a");

    expect(tube?.style.width).toBe("160px");
    expect(tube?.getAttribute("aria-label")).toBe("Tube Game, Owned");
    expect(tube?.querySelector(`.${styles.spineName}`)?.textContent).toBe(
      "Tube Game"
    );
    expect(tube?.querySelector("img")).toBeNull();
  });

  it("opens a box's expansions from its count, and closes them on Escape, focus back on the count", () => {
    render("spine");
    const count = entry("CATAN").querySelector("button");
    if (count === null) {
      throw new Error("No expansion count");
    }
    const panel = container.querySelector(
      `#${CSS.escape(count.getAttribute("aria-controls") ?? "")}`
    );

    expect(count.textContent).toBe("2");
    expect(count.getAttribute("aria-label")).toBe("2 expansions of CATAN");
    expect(count.getAttribute("aria-expanded")).toBe("false");
    expect(panel?.hasAttribute("hidden")).toBe(true);
    expect(entry("Azul").querySelector("button")).toBeNull();

    act(() => {
      count.click();
    });

    expect(count.getAttribute("aria-expanded")).toBe("true");
    expect(panel?.hasAttribute("hidden")).toBe(false);
    expect(expansionsOf("CATAN").map((item) => item.href)).toEqual([
      `/u/Alice/g/927-catan-cities-knights${SPINE}`,
      `/u/Alice/g/926-catan-seafarers${SPINE}`,
    ]);

    const link = panel?.querySelector("a");
    act(() => {
      link?.focus();
      link?.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true })
      );
    });

    expect(count.getAttribute("aria-expanded")).toBe("false");
    expect(panel?.hasAttribute("hidden")).toBe(true);
    expect(document.activeElement).toBe(count);
  });

  it("closes a box's expansions as the router hides the page, so they are not open on the way back", () => {
    render("spine", { mode: "visible" });
    openCatanExpansions();

    render("spine", { mode: "hidden" });
    render("spine", { mode: "visible" });

    const count = entry("CATAN").querySelector("button");
    expect(count?.getAttribute("aria-expanded")).toBe("false");
  });

  it("closes a box's expansions when focus moves outside its entry, and keeps them open while it moves inside", () => {
    render("spine");
    const { count, panel } = openCatanExpansions();
    const outside = entry("Azul").querySelector("a");

    act(() => {
      panel?.querySelector("a")?.focus();
    });
    expect(count.getAttribute("aria-expanded")).toBe("true");

    act(() => {
      outside?.focus();
    });
    expect(count.getAttribute("aria-expanded")).toBe("false");
    expect(panel?.hasAttribute("hidden")).toBe(true);
  });

  it("keeps a box's expansions open when the visitor clicks the list's own text, and closes them on a click outside", () => {
    render("spine");
    const { count, panel } = openCatanExpansions();
    const text = panel?.querySelector("li") ?? panel;

    act(() => {
      text?.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      // Focus falls to the page, with no element gaining it.
      count.blur();
    });
    expect(count.getAttribute("aria-expanded")).toBe("true");

    act(() => {
      entry("Azul").dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(count.getAttribute("aria-expanded")).toBe("false");
  });

  it("keeps a box's expansions open through a touch scroll, which presses outside but completes no click", () => {
    render("spine");
    const { count } = openCatanExpansions();

    act(() => {
      entry("Azul").dispatchEvent(
        new MouseEvent("pointerdown", { bubbles: true })
      );
      entry("Azul").dispatchEvent(
        new MouseEvent("pointercancel", { bubbles: true })
      );
    });

    expect(count.getAttribute("aria-expanded")).toBe("true");
  });

  it("keeps a box's expansions open when only the window's height changes, and closes them when its width does", () => {
    render("spine");
    const { count } = openCatanExpansions();
    const openedWidth = window.innerWidth;

    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(count.getAttribute("aria-expanded")).toBe("true");

    vi.spyOn(window, "innerWidth", "get").mockReturnValue(openedWidth + 100);
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });
    expect(count.getAttribute("aria-expanded")).toBe("false");
  });

  it("opens a box's expansions toward the side of the row with room, measured on open", () => {
    render("spine");
    const list = container.querySelector('ul[aria-label="Games"]');
    const catan = entry("CATAN");
    if (list === null) {
      throw new Error("No list");
    }
    vi.spyOn(list, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 320, 600)
    );
    vi.spyOn(catan, "getBoundingClientRect").mockReturnValue(
      new DOMRect(240, 0, 40, 600)
    );

    const { panel } = openCatanExpansions();

    expect(panel?.getAttribute("data-side")).toBe("end");
  });

  it("leaves Escape alone while the list is closed", () => {
    render("spine");
    const count = entry("CATAN").querySelector("button");
    const press = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });

    act(() => {
      count?.focus();
      count?.dispatchEvent(press);
    });

    expect(press.defaultPrevented).toBe(false);
    expect(count?.getAttribute("aria-expanded")).toBe("false");
  });
});

/**
 * Lays the list out as rows of `ROW_HEIGHT`, or `rowHeight`, in a window 800 px tall, scrolled by
 * `top`; both are read at each measure.
 */
const ROW_HEIGHT = 100;

function layOutRows(scrolled: {
  top: number;
  rowHeight?: number;
  isHidden?: boolean;
}) {
  vi.stubGlobal("innerHeight", 800);
  // jsdom lays nothing out and reports no rects; only their number is read.
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(() =>
    Object.assign([], { length: scrolled.isHidden ? 0 : 1, item: () => null })
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function rowRect(this: Element) {
      const index = [...(this.parentElement?.children ?? [])].indexOf(this);
      const { top, rowHeight = ROW_HEIGHT } = scrolled;
      return new DOMRect(0, index * rowHeight - top, 390, rowHeight);
    }
  );
}

/** The names of the entries built whole, first and last, and how many there are. */
function nearEntries() {
  const near = entries().flatMap((candidate, index) =>
    candidate.querySelector("[data-box-slot]") === null ? [] : [index]
  );

  return { first: near[0], last: near.at(-1), count: near.length };
}

describe("CollectionView's entries far from the window", () => {
  const MANY = Array.from({ length: 200 }, (_, index) =>
    card({
      bggId: 1000 + index,
      name: `Game ${String(index).padStart(3, "0")}`,
      flags: { ...NO_FLAGS, owned: true },
    })
  );

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each<CollectionViewName>(["column", "grid"])(
    "are their text and link in the %s, with no cover, and are built whole as the page scrolls to them",
    (view) => {
      const scrolled = { top: 0 };
      layOutRows(scrolled);
      render(view, { items: MANY });

      // The first render's, which reach far enough past the window's 8 rows.
      expect(nearEntries()).toEqual({
        first: 0,
        last: FIRST_NEAR_COUNT - 1,
        count: FIRST_NEAR_COUNT,
      });
      const far = entry("Game 150");
      const link = far.querySelector("a");
      expect(far.querySelector("img, [data-box-slot]")).toBeNull();
      expect(link?.getAttribute("href")).toContain("/g/1150-game-150");
      expect(link?.textContent).toContain("Game 150");

      scrolled.top = 150 * ROW_HEIGHT;
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });

      expect(far.querySelector("[data-box-slot]")).not.toBeNull();
      expect(entry("Game 000").querySelector("[data-box-slot]")).toBeNull();
      // One element as it nears, so focus on it stays.
      expect(far.querySelector("a")).toBe(link);
    }
  );

  it("are measured anew only once the page nears their end", () => {
    const scrolled = { top: 0 };
    layOutRows(scrolled);
    render("column", { items: MANY });

    scrolled.top = 3 * ROW_HEIGHT;
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(nearEntries().last).toBe(FIRST_NEAR_COUNT - 1);

    scrolled.top = 12 * ROW_HEIGHT;
    act(() => {
      window.dispatchEvent(new Event("scroll"));
    });
    expect(nearEntries().last).toBe(32);
  });

  it("are only those near the window after a view that fits more games in it", () => {
    const laidOut = { top: 0, rowHeight: 10 };
    layOutRows(laidOut);
    render("grid", { items: MANY });
    expect(nearEntries().count).toBe(MANY.length);

    laidOut.rowHeight = ROW_HEIGHT;
    render("column", { items: MANY });

    expect(nearEntries().count).toBe(FIRST_NEAR_COUNT);
  });

  it("ask for a cover that failed to load once, however often they near the window", () => {
    const scrolled = { top: 0 };
    layOutRows(scrolled);
    render("column", {
      items: MANY.map((game) => ({
        ...game,
        box: box({
          front: {
            kind: "cover",
            url: "https://cdn.example.com/covers/1.webp",
            srcSet: undefined,
          },
        }),
      })),
    });
    act(() => {
      entry("Game 000").querySelector("img")?.dispatchEvent(new Event("error"));
    });
    for (const top of [150 * ROW_HEIGHT, 0]) {
      scrolled.top = top;
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });
    }

    expect(entry("Game 000").querySelector("[data-box-slot]")).not.toBeNull();
    expect(entry("Game 000").querySelector("img")).toBeNull();
    expect(entry("Game 001").querySelector("img")).not.toBeNull();
  });

  it("show the same names and links as the near ones in the spine view", () => {
    layOutRows({ top: 0 });
    render("spine", { items: MANY });

    expect(entries()).toHaveLength(200);
    expect(
      entry("Game 150").querySelector("a")?.getAttribute("href")
    ).toContain("/g/1150-game-150");
  });

  it("start no new wait for a pending cover as they near the window", () => {
    vi.useFakeTimers();
    try {
      const scrolled = { top: 0 };
      layOutRows(scrolled);
      render("column", {
        items: MANY.map((game) => ({
          ...game,
          box: box({ front: { kind: "pending" } }),
        })),
      });
      act(() => {
        vi.advanceTimersByTime(COVER_WAIT_MS);
      });

      scrolled.top = 150 * ROW_HEIGHT;
      act(() => {
        window.dispatchEvent(new Event("scroll"));
      });

      const neared = entry("Game 150");
      expect(neared.querySelector("[data-box-slot]")).not.toBeNull();
      expect(neared.querySelector("img")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("stay as they were while the page is hidden and its list has no size", () => {
    const laidOut = { top: 0, rowHeight: ROW_HEIGHT, isHidden: false };
    layOutRows(laidOut);
    render("column", { items: MANY });

    laidOut.rowHeight = 0;
    laidOut.isHidden = true;
    act(() => {
      window.dispatchEvent(new Event("resize"));
    });

    expect(nearEntries().count).toBe(FIRST_NEAR_COUNT);
  });

  it("link to the new state, as the near ones do, once it changes", () => {
    layOutRows({ top: 0 });
    render("column", { items: MANY });

    render("column", { items: MANY, state: { players: 4 } });
    render("column", { items: MANY, state: { sort: "year" } });

    for (const name of ["Game 000", "Game 150"]) {
      expect(entry(name).querySelector("a")?.getAttribute("href")).toContain(
        "sort=year"
      );
    }
  });

  it("keep the open game's entry whole wherever it stands, and once it closes, for its box to travel back to", () => {
    layOutRows({ top: 0 });
    render("column", { items: MANY, openGameId: 1150 });
    const slot = entry("Game 150").querySelector("[data-box-slot]");
    expect(slot).not.toBeNull();

    render("column", { items: MANY });

    expect(entry("Game 150").querySelector("[data-box-slot]")).toBe(slot);
    expect(entry("Game 149").querySelector("[data-box-slot]")).toBeNull();
  });
});

describe("CollectionView's open game", () => {
  /** The links marked as the current page, by their text or, for a box, their game's id. */
  function currentLinks(): string[] {
    return [...container.querySelectorAll('a[aria-current="page"]')].map(
      (link) => link.getAttribute("href") ?? ""
    );
  }

  it.each([
    ["column", null, `/u/Alice/g/13-catan${STATE}`],
    ["grid", "grid", `/u/Alice/g/13-catan${GRID}`],
    ["spine", "spine", `/u/Alice/g/13-catan${SPINE}`],
  ] as const)(
    "marks the open game's link in the %s view as the current page, and no other",
    (_name, view, href) => {
      render(view, { openGameId: 13 });

      expect(currentLinks()).toEqual([href]);
      // The box beside the column's name is hidden from assistive technology, so it is not marked.
      expect(
        entry("CATAN").querySelector('a[aria-hidden="true"][aria-current]')
      ).toBeNull();
    }
  );

  it.each([
    ["column", null],
    ["grid", "grid"],
    ["spine", "spine"],
  ] as const)(
    "marks the open game's whole entry in the %s view, its box and its text",
    (_name, view) => {
      render(view, { openGameId: 13 });

      expect(wears(entry("CATAN"), "openEntry")).toBe(true);
      expect(wears(entry("Azul"), "openEntry")).toBe(false);
    }
  );

  it.each([
    ["column", null],
    ["grid", "grid"],
  ] as const)(
    "says how each game plays in the %s view, and nothing where BGG says nothing",
    (_name, view) => {
      render(view, {
        items: [
          card({
            bggId: 13,
            name: "CATAN",
            flags: { ...NO_FLAGS, owned: true },
            minPlayers: 3,
            maxPlayers: 4,
            bestPlayerCounts: [4],
            weight: 2.3,
          }),
          card({
            bggId: 2,
            name: "Azul",
            flags: { ...NO_FLAGS, owned: true },
          }),
        ],
      });
      function factsOf(name: string) {
        return [
          ...entry(name).querySelectorAll(`.${styles.playFacts} > li`),
        ].map((fact) => fact.textContent);
      }

      expect(factsOf("CATAN")).toEqual([
        "3–4 players",
        "Optimal 4",
        "Weight 2.3",
      ]);
      expect(factsOf("Azul")).toEqual([]);
    }
  );

  it("marks nothing with no game open, or one the view does not show", () => {
    render(null);
    expect(currentLinks()).toEqual([]);

    render(null, { openGameId: 99999 });
    expect(currentLinks()).toEqual([]);
    expect(container.querySelector(`.${styles.openEntry}`)).toBeNull();
  });

  it.each([
    ["column", null],
    ["grid", "grid"],
  ] as const)(
    "marks an open expansion's name in the %s, which is no link, and not its base game",
    (_name, view) => {
      render(view, { openGameId: 926 });

      expect(currentLinks()).toEqual([]);
      const marked = container.querySelector('[aria-current="true"]');
      expect(marked?.textContent).toBe("Catan: Seafarers");
      expect(wears(marked, "openExpansion")).toBe(true);
      expect(container.querySelector(`.${styles.openEntry}`)).toBeNull();
    }
  );

  it("marks an open expansion's link in a spine's list as the current page, and not its base game", () => {
    render("spine", { openGameId: 926 });

    expect(currentLinks()).toEqual([`/u/Alice/g/926-catan-seafarers${SPINE}`]);
    expect(
      wears(container.querySelector('a[aria-current="page"]'), "openExpansion")
    ).toBe(true);
    expect(container.querySelector(`.${styles.openEntry}`)).toBeNull();
  });

  it("names each entry by its game, so the open one can be found and scrolled to", () => {
    render("grid");

    expect(entries().map((item) => item.dataset.entryId)).toEqual([
      "2",
      "13",
      "40",
      "5",
    ]);
  });
});
