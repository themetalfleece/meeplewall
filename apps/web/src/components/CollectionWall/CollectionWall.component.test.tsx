// @vitest-environment jsdom

import { act, type ComponentProps, use } from "react";
import { createRoot, type Root } from "react-dom/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type {
  BoxWallOptions,
  WallBoxPlacement,
  WallBoxStatus,
} from "@meeplewall/renderer/types";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { COLLECTION_3D_STORAGE_KEY } from "@/components/CollectionViews/CollectionViews.constants";
import viewStyles from "@/components/CollectionViews/CollectionViews.module.css";
import { BoxViewStore } from "@/components/GameBoxViewer/BoxViewStore";
import {
  BOX_VIEW_STORAGE_KEY,
  CANCEL_3D_LABEL,
  CONTEXT_LOST_LINE,
  CORAL_CARD_TOKENS,
  LOAD_FAILED_LINE,
  LOADING_3D_LINE,
  NO_WEBGL_LINE,
  SHELF_CARD_TOKENS,
  SLOW_DEVICE_LINE,
  TITLE_CARD_FONT_TOKEN,
  TRY_3D_LABEL,
} from "@/components/GameBoxViewer/GameBoxViewer.constants";
import type { DeviceCheck } from "@/components/GameBoxViewer/GameBoxViewer.types";
import type { CollectionBox } from "@/lib/collection/collection-box";
import {
  type CollectionQuery,
  DEFAULT_COLLECTION_QUERY,
} from "@/lib/collection/collection-state";
import type {
  BaseGameCard,
  CollectionCard,
  ShelfTab,
} from "@/lib/collection/collections";
import { routes } from "@/lib/navigation/route-params";
import { BoxWallLoader } from "./BoxWallLoader";
import {
  READY_3D_BOXES_LINE,
  READY_LINE_CLEAR_MS,
  SHOW_FLAT_COVERS_LABEL,
  WALL_SWITCH_LABELS,
} from "./CollectionWall.constants";
import { WALL_LINE_SIZERS } from "./CollectionWall.data";
import {
  BoxWallLoaderContext,
  CollectionBoxViewStoreContext,
} from "./CollectionWall.hooks";
import wallStyles from "./CollectionWall.module.css";
import type { MountBoxWall } from "./CollectionWall.types";

vi.mock("next/link", () => ({
  default: ({ href, ...props }: ComponentProps<"a"> & { href: string }) => (
    <a href={href} {...props} />
  ),
}));

// The router reads the state from the address, and no game is open unless a test opens one.
const navigation = vi.hoisted((): { params: Record<string, string> } => ({
  params: {},
}));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(window.location.search),
  useParams: () => navigation.params,
  useRouter: () => ({ push: vi.fn() }),
}));

const { BoxTravel } = await import("@/components/BoxTravel/BoxTravel");
const { BoxTravelContext } = await import(
  "@/components/BoxTravel/BoxTravel.hooks"
);
const { CollectionBrowser } = await import(
  "@/components/CollectionBrowser/CollectionBrowser.component"
);
const { SHEET_QUERY } = await import(
  "@/components/GameSheet/GameSheet.constants"
);
const { forgetSharedSlowVerdicts, isSharedSlowVerdict, noteRenderersOverlap } =
  await import("@/components/GameSheet/GameSheet.hooks");

const STRONG: DeviceCheck = { webgl: true, weak: false };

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
    front: {
      kind: "cover",
      url: "https://cdn.example.com/covers/13.webp",
      srcSet: undefined,
    },
    model: {
      shape: { kind: "box" },
      size: { width: 229, height: 305, depth: 51 },
      coverAspect: 0.75,
      sideColor: "#7a3b2e",
      edgeColor: "#49231b",
    },
    frontWidthMm: 229,
    frontHeightMm: 305,
    spineWidthMm: 51,
    spineHeightMm: 305,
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
    flags: { ...NO_FLAGS, owned: true },
    baseGameIds: [],
    badges: [],
    isExpansion: false,
    box: box(),
    ...overrides,
  };
}

const ITEMS: CollectionCard[] = [
  card({ bggId: 13, name: "CATAN", year: 1995 }),
  card({ bggId: 3, name: "Brass", year: 2018 }),
];

const SHELVES: ShelfTab[] = [
  { shelf: "owned", label: "Owned", count: 2 },
  { shelf: "preordered", label: "Pre-ordered", count: 0 },
  { shelf: "wishlist", label: "Wishlist", count: 0 },
  { shelf: "wantToBuy", label: "Want to buy", count: 0 },
  { shelf: "wantToPlay", label: "Want to play", count: 0 },
  { shelf: "wantInTrade", label: "Want in trade", count: 0 },
  { shelf: "forTrade", label: "For trade", count: 0 },
  { shelf: "previouslyOwned", label: "Previously owned", count: 0 },
];

/** What the fake wall was asked to do. */
interface FakeWall {
  mounts: number;
  unmounts: number;
  options: BoxWallOptions | undefined;
  placements: Map<HTMLElement, WallBoxPlacement>;
  lifts: Array<{ element: HTMLElement; lifted: boolean }>;
  hides: Array<{ element: HTMLElement; hidden: boolean }>;
  /** Every setBox and removeBox, in order. */
  calls: string[];
  redraws: number;
}

let container: HTMLDivElement;
let root: Root;
let wall: FakeWall;

const mountBoxWall: MountBoxWall = ({ container: host, options }) => {
  wall.mounts += 1;
  wall.options = options;
  const canvas = document.createElement("canvas");
  host.append(canvas);
  return {
    setBox: (placement) => {
      wall.calls.push("setBox");
      wall.placements.set(placement.element, placement);
    },
    removeBox: (element) => {
      wall.calls.push("removeBox");
      wall.placements.delete(element);
    },
    setLifted: (lift) => {
      wall.lifts.push(lift);
    },
    pictureOf: () => null,
    setHidden: (hide) => {
      wall.hides.push(hide);
    },
    redraw: () => {
      wall.redraws += 1;
    },
    unmount: () => {
      wall.unmounts += 1;
      canvas.remove();
    },
  };
};

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  navigation.params = {};
  wall = {
    mounts: 0,
    unmounts: 0,
    options: undefined,
    placements: new Map(),
    lifts: [],
    hides: [],
    calls: [],
    redraws: 0,
  };
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  // The stylesheet's tokens, which the wall reads as colour strings.
  const style = document.documentElement.style;
  style.setProperty(TITLE_CARD_FONT_TOKEN, "Comfortaa, sans-serif");
  for (const tokens of [
    ...Object.values(SHELF_CARD_TOKENS),
    CORAL_CARD_TOKENS,
  ]) {
    style.setProperty(tokens.background, "#c4473d");
    style.setProperty(tokens.ink, "#ffffff");
  }
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  forgetSharedSlowVerdicts();
  act(() => {
    root.unmount();
  });
  container.remove();
  localStorage.clear();
  document.documentElement.removeAttribute("style");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Reports the wall's device slow, as its frame-time probe does. */
function slowWall() {
  const onSlow = wall.options?.onSlow;
  if (onSlow === undefined) {
    throw new Error("The wall measures no frame time");
  }
  act(() => {
    onSlow();
  });
}

/** Makes the window as narrow as a phone's, where a game opens as a sheet over the view. */
function stubSheetScreen() {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media === SHEET_QUERY,
    media,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function query(overrides: Partial<CollectionQuery> = {}): CollectionQuery {
  return { ...DEFAULT_COLLECTION_QUERY, ...overrides };
}

function renderPage({
  device = STRONG,
  importMountBoxWall = () => Promise.resolve(mountBoxWall),
  initialQuery = query(),
  items = ITEMS,
  isPreloaded = false,
  travel = new BoxTravel(),
}: {
  device?: DeviceCheck | null;
  importMountBoxWall?: () => Promise<MountBoxWall>;
  initialQuery?: CollectionQuery;
  items?: CollectionCard[];
  /** The wall's code is already loaded, as on a second collection visited in the tab. */
  isPreloaded?: boolean;
  travel?: InstanceType<typeof BoxTravel>;
} = {}) {
  const inspectDevice = vi.fn(() => device);
  const store = new BoxViewStore({
    storage: () => localStorage,
    storageKey: COLLECTION_3D_STORAGE_KEY,
    inspectDevice,
  });
  const importer = vi.fn(importMountBoxWall);
  const loader = new BoxWallLoader({
    importMountBoxWall: importer,
    loaded: isPreloaded ? mountBoxWall : null,
  });
  // The page is served the state its address names.
  window.history.replaceState(
    null,
    "",
    routes.collectionState({ username: "Alice", query: initialQuery })
  );
  function draw(shown: CollectionCard[]) {
    act(() => {
      root.render(
        <CollectionBoxViewStoreContext value={store}>
          <BoxWallLoaderContext value={loader}>
            <BoxTravelContext value={travel}>
              <CollectionBrowser
                username="Alice"
                shelves={SHELVES}
                items={shown}
                tags={[]}
              />
            </BoxTravelContext>
          </BoxWallLoaderContext>
        </CollectionBoxViewStoreContext>
      );
    });
  }
  draw(items);

  return { inspectDevice, importer, store, rerender: draw };
}

/** Lets the wall's code load, the browser paint and every front's image load, so the wall mounts. */
async function settle() {
  await waitForPaint();
  loadImages();
}

/**
 * Lets the wall's code load and the browser paint, so a wanted wall has mounted. The mount waits
 * for a frame, then a task, on a page no one is using (`whenPageIsQuiet`), so this waits for one frame and one task asked
 * for after it, which run after the mount's own however busy the machine is. A fixed wait alone
 * loses that race on a loaded machine, as under a full `pnpm test`.
 */
async function waitForPaint() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 40));
  });
  await act(async () => {
    await new Promise((resolve) => {
      requestAnimationFrame(() => {
        setTimeout(resolve, 0);
      });
    });
  });
}

/** Has every front's image load, as the browser does once it has the file. */
function loadImages() {
  act(() => {
    for (const image of container.querySelectorAll("img")) {
      image.dispatchEvent(new Event("load"));
    }
  });
}

function switchButton(): HTMLButtonElement {
  const found = container.querySelector<HTMLButtonElement>(
    `button.${wallStyles.switch}`
  );
  if (found === null) {
    throw new Error("No 3D switch");
  }

  return found;
}

function wallLine(): string {
  const line = [...container.querySelectorAll('p[role="status"]')].find(
    (candidate) => candidate.querySelector("span") === null
  );

  return line?.textContent ?? "";
}

function report({
  element,
  status,
}: {
  element: HTMLElement;
  status: WallBoxStatus;
}) {
  act(() => {
    wall.placements.get(element)?.onStatus(status);
  });
}

function drawAll() {
  for (const element of [...wall.placements.keys()]) {
    report({ element, status: { kind: "drawn" } });
  }
}

function fronts(): HTMLElement[] {
  return [...container.querySelectorAll<HTMLElement>(`.${viewStyles.front}`)];
}

describe("The collection's 3D wall", () => {
  it("paints the flat view first, then places every box on one wall over its slot", async () => {
    renderPage({ isPreloaded: true });

    expect(wall.mounts).toBe(0);
    expect(fronts()).toHaveLength(2);

    await settle();

    expect(wall.mounts).toBe(1);
    expect(container.querySelectorAll("canvas")).toHaveLength(1);
    expect([...wall.placements.keys()]).toEqual(fronts());
    const placed = wall.placements.get(fronts()[0] ?? document.body);
    expect(placed?.box).toMatchObject({
      view: "column",
      card: {
        name: "Brass",
        year: 2018,
        background: "#c4473d",
        ink: "#ffffff",
      },
      game: {
        covers: { front: "https://cdn.example.com/covers/13.webp" },
        coverAspect: 0.75,
        sideColor: "#7a3b2e",
      },
    });
  });

  it("lends its mounted wall to the travelling box, to hide the box of the entry it sets off from, and takes it back as the wall goes", async () => {
    const travel = new BoxTravel();
    const attach = vi.spyOn(travel, "attachWall");
    const detach = vi.spyOn(travel, "detachWall");
    renderPage({ isPreloaded: true, travel });
    expect(attach).not.toHaveBeenCalled();

    await settle();
    expect(attach).toHaveBeenCalledOnce();
    const lent = attach.mock.calls[0]?.[0];
    lent?.setHidden({ element: fronts()[0] ?? document.body, hidden: true });
    expect(wall.hides).toEqual([{ element: fronts()[0], hidden: true }]);

    act(() => {
      switchButton().click();
    });
    expect(detach).toHaveBeenCalledWith(lent);
  });

  it("hides each flat front once its box draws, keeping its links and names", async () => {
    renderPage();
    await settle();
    const [first, second] = fronts();
    if (first === undefined || second === undefined) {
      throw new Error("Two fronts");
    }

    report({ element: first, status: { kind: "drawn" } });

    expect(first.classList.contains(viewStyles.drawn ?? "")).toBe(true);
    expect(second.classList.contains(viewStyles.drawn ?? "")).toBe(false);
    expect(first.closest("li")?.querySelector("a")?.pathname).toContain("/g/3");
    const names = [...container.querySelectorAll(`a.${viewStyles.name}`)].map(
      (link) => link.textContent
    );
    expect(names).toEqual(["Brass", "CATAN"]);
  });

  it("offers flat covers once a box shows, and before that offers to cancel 3D", async () => {
    renderPage();
    await settle();

    expect(switchButton().textContent).toBe(CANCEL_3D_LABEL);

    drawAll();

    expect(switchButton().textContent).toBe(SHOW_FLAT_COVERS_LABEL);
  });

  it("keeps a box that cannot be drawn flat in its slot, and logs it", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    renderPage();
    await settle();
    const [first, second] = fronts();
    if (first === undefined || second === undefined) {
      throw new Error("Two fronts");
    }

    report({
      element: first,
      status: {
        kind: "failed",
        reason: "scene-failed",
        cause: new Error("bad size"),
      },
    });
    report({ element: second, status: { kind: "drawn" } });

    expect(first.classList.contains(viewStyles.drawn ?? "")).toBe(false);
    expect(second.classList.contains(viewStyles.drawn ?? "")).toBe(true);
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining('"reason":"scene_failed"')
    );
  });

  it("does not log a cover that did not load", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    renderPage();
    await settle();
    const [first] = fronts();
    if (first === undefined) {
      throw new Error("A front");
    }

    report({
      element: first,
      status: { kind: "failed", reason: "cover-failed" },
    });

    expect(consoleError).not.toHaveBeenCalled();
  });

  it("loads the wall's code only once the view turns 3D, and goes flat for good on the switch", async () => {
    localStorage.setItem(
      COLLECTION_3D_STORAGE_KEY,
      JSON.stringify({ mode: "2d", by: "visitor" })
    );
    const { importer } = renderPage();
    await settle();

    expect(importer).not.toHaveBeenCalled();
    expect(wall.mounts).toBe(0);
    expect(switchButton().textContent).toBe(TRY_3D_LABEL);
    expect(wallLine()).toBe("");

    act(() => {
      switchButton().click();
    });

    expect(switchButton().textContent).toBe(CANCEL_3D_LABEL);
    expect(wallLine()).toBe(LOADING_3D_LINE);
    await settle();
    expect(importer).toHaveBeenCalledOnce();
    drawAll();
    expect(wallLine()).toBe(READY_3D_BOXES_LINE);

    act(() => {
      switchButton().click();
    });

    expect(wall.unmounts).toBe(1);
    expect(
      fronts().some((front) => front.classList.contains(viewStyles.drawn ?? ""))
    ).toBe(false);
    expect(localStorage.getItem(COLLECTION_3D_STORAGE_KEY)).toBe(
      JSON.stringify({ mode: "2d", by: "visitor" })
    );
  });

  it("keeps its choice apart from the game page's", async () => {
    localStorage.setItem(
      BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "2d", by: "visitor" })
    );
    renderPage();
    await settle();

    expect(wall.mounts).toBe(1);

    drawAll();
    act(() => {
      switchButton().click();
    });

    expect(localStorage.getItem(BOX_VIEW_STORAGE_KEY)).toBe(
      JSON.stringify({ mode: "2d", by: "visitor" })
    );
    expect(localStorage.getItem(COLLECTION_3D_STORAGE_KEY)).toBe(
      JSON.stringify({ mode: "2d", by: "visitor" })
    );
  });

  it("hides the switch and says why where the browser has no WebGL, loading nothing", async () => {
    const { importer } = renderPage({ device: { webgl: false } });
    await settle();

    expect(switchButton().hidden).toBe(true);
    expect(wallLine()).toBe(NO_WEBGL_LINE);
    expect(importer).not.toHaveBeenCalled();
  });

  it("goes flat with the game page's line when the wall finds the device slow, and remembers it", async () => {
    renderPage();
    await settle();
    drawAll();
    const onSlow = wall.options?.onSlow;
    if (onSlow === undefined) {
      throw new Error("The wall measures no frame time");
    }

    act(() => {
      onSlow();
    });

    expect(wallLine()).toBe(SLOW_DEVICE_LINE);
    expect(switchButton().textContent).toBe(TRY_3D_LABEL);
    expect(wall.unmounts).toBe(1);
    expect(localStorage.getItem(COLLECTION_3D_STORAGE_KEY)).toBe(
      JSON.stringify({ mode: "2d", by: "check" })
    );
    expect(localStorage.getItem(BOX_VIEW_STORAGE_KEY)).toBeNull();
  });

  it("goes flat for this visit only, storing nothing, when its probe finds it slow under a game's sheet whose 3D box draws too", async () => {
    navigation.params = { uId: "Alice", gId: "13-catan" };
    stubSheetScreen();
    const pane = document.createElement("div");
    pane.setAttribute("data-game-pane", "");
    pane.setAttribute("data-open", "");
    pane.append(document.createElement("div"));
    pane.firstElementChild?.setAttribute("data-box-drawing", "");
    document.body.append(pane);
    renderPage();
    await settle();
    drawAll();

    slowWall();
    pane.remove();

    expect(wallLine()).toBe(SLOW_DEVICE_LINE);
    expect(switchButton().textContent).toBe(TRY_3D_LABEL);
    expect(wall.unmounts).toBe(1);
    expect(localStorage.getItem(COLLECTION_3D_STORAGE_KEY)).toBeNull();
  });

  it("goes flat for this visit only, storing nothing, when a game's box that mounted after it has gone again", async () => {
    navigation.params = { uId: "Alice", gId: "13-catan" };
    stubSheetScreen();
    renderPage();
    await settle();
    drawAll();

    // A game's box mounts on the sheet over the drawing wall, as its mount notes, then goes.
    const pane = document.createElement("div");
    pane.setAttribute("data-game-pane", "");
    pane.setAttribute("data-open", "");
    const stage = document.createElement("div");
    stage.setAttribute("data-box-drawing", "");
    pane.append(stage);
    document.body.append(pane);
    noteRenderersOverlap();
    pane.remove();
    slowWall();

    expect(wallLine()).toBe(SLOW_DEVICE_LINE);
    expect(localStorage.getItem(COLLECTION_3D_STORAGE_KEY)).toBeNull();
  });

  it("notes that it drew under a game's box when it mounts while the box draws, for the box's own verdict", async () => {
    navigation.params = { uId: "Alice", gId: "13-catan" };
    stubSheetScreen();
    const pane = document.createElement("div");
    pane.setAttribute("data-game-pane", "");
    pane.setAttribute("data-open", "");
    const stage = document.createElement("div");
    stage.setAttribute("data-box-drawing", "");
    pane.append(stage);
    document.body.append(pane);
    renderPage();
    await settle();
    pane.remove();

    expect(
      isSharedSlowVerdict({
        isOtherDrawing: false,
        wasOtherDrawingAtStart: false,
      })
    ).toBe(true);
  });

  it("goes flat for this visit only, storing nothing, when the game's box it started under has gone since", async () => {
    navigation.params = { uId: "Alice", gId: "13-catan" };
    stubSheetScreen();
    const pane = document.createElement("div");
    pane.setAttribute("data-game-pane", "");
    pane.setAttribute("data-open", "");
    const stage = document.createElement("div");
    stage.setAttribute("data-box-drawing", "");
    pane.append(stage);
    document.body.append(pane);
    renderPage();
    await settle();
    drawAll();

    pane.remove();
    slowWall();

    expect(wallLine()).toBe(SLOW_DEVICE_LINE);
    expect(localStorage.getItem(COLLECTION_3D_STORAGE_KEY)).toBeNull();
  });

  it("stores the slow verdict its probe finds under a game's sheet whose box is flat, and marks its host only while mounted", async () => {
    navigation.params = { uId: "Alice", gId: "13-catan" };
    stubSheetScreen();
    renderPage();
    await settle();
    drawAll();
    expect(container.querySelector("[data-wall-drawing]")).not.toBeNull();

    slowWall();

    expect(container.querySelector("[data-wall-drawing]")).toBeNull();
    expect(localStorage.getItem(COLLECTION_3D_STORAGE_KEY)).toBe(
      JSON.stringify({ mode: "2d", by: "check" })
    );
  });

  it("keeps one wall as a game's sheet opens over it and closes", async () => {
    stubSheetScreen();
    const { rerender } = renderPage();
    await settle();

    navigation.params = { uId: "Alice", gId: "13-catan" };
    rerender(ITEMS);
    await settle();
    navigation.params = {};
    rerender(ITEMS);
    await settle();

    expect(wall.mounts).toBe(1);
    expect(wall.unmounts).toBe(0);
  });

  it("measures no frame time for 3D the visitor chose", async () => {
    localStorage.setItem(
      COLLECTION_3D_STORAGE_KEY,
      JSON.stringify({ mode: "3d", by: "visitor" })
    );
    renderPage();
    await settle();

    expect(wall.mounts).toBe(1);
    expect(wall.options?.onSlow).toBeUndefined();
  });

  it("says 3D stopped when the wall loses its context, and tries a fresh wall on the switch", async () => {
    renderPage();
    await settle();
    drawAll();

    act(() => {
      wall.options?.onFailure?.("context-lost");
    });

    expect(wallLine()).toBe(CONTEXT_LOST_LINE);
    expect(switchButton().textContent).toBe(TRY_3D_LABEL);
    expect(wall.unmounts).toBe(1);

    act(() => {
      switchButton().click();
    });
    await settle();

    expect(wall.mounts).toBe(2);
  });

  it("says 3D could not load when its code fails, and fetches it afresh on the switch", async () => {
    const importMountBoxWall = vi
      .fn<() => Promise<MountBoxWall>>()
      .mockRejectedValueOnce(new Error("Failed to load chunk"))
      .mockResolvedValue(mountBoxWall);
    renderPage({ importMountBoxWall });
    await settle();

    expect(wallLine()).toBe(LOAD_FAILED_LINE);
    expect(switchButton().textContent).toBe(TRY_3D_LABEL);

    act(() => {
      switchButton().click();
    });
    await settle();

    expect(importMountBoxWall).toHaveBeenCalledTimes(2);
    expect(wall.mounts).toBe(1);
  });

  it("checks nothing and holds the switch's room while no game shows", async () => {
    const { inspectDevice } = renderPage({ items: [] });
    await settle();

    expect(inspectDevice).not.toHaveBeenCalled();
    expect(switchButton().hidden).toBe(true);
  });

  it("turns a grid box while the pointer is over its card or the name has focus", async () => {
    renderPage({ initialQuery: query({ view: "grid" }) });
    await settle();
    const [first] = fronts();
    const link = first?.closest("li")?.querySelector("a");
    if (first === undefined || link === null || link === undefined) {
      throw new Error("A grid link");
    }

    act(() => {
      link.dispatchEvent(
        new PointerEvent("pointerover", {
          bubbles: true,
          relatedTarget: document.body,
        })
      );
    });
    act(() => {
      link.dispatchEvent(
        new PointerEvent("pointerout", {
          bubbles: true,
          relatedTarget: document.body,
        })
      );
    });
    act(() => {
      link.focus();
    });

    expect(wall.lifts).toEqual([
      { element: first, lifted: true },
      { element: first, lifted: false },
      { element: first, lifted: true },
    ]);
    expect(wall.placements.get(first)?.box.view).toBe("grid");
  });

  it("stands spines on the wall, keeping their name over the 3D spine in place of their flat fill", async () => {
    renderPage({ initialQuery: query({ view: "spine" }) });
    await settle();
    const spines = [...wall.placements.keys()];
    const [spine] = spines;
    if (spine === undefined) {
      throw new Error("A spine");
    }
    expect(spines).toHaveLength(2);
    expect(spine.getAttribute("style")).toContain("background");

    drawAll();

    expect(spine.classList.contains(viewStyles.drawn ?? "")).toBe(true);
    expect(spine.getAttribute("style")).not.toContain("background");
    expect(spine.textContent).toContain("Brass");
    expect(wall.placements.get(spine)?.box.view).toBe("spine");
  });
});

/** The store a page with no provider uses, once `ReadStore` has rendered. */
let defaultStore: BoxViewStore | null = null;

function ReadStore() {
  defaultStore = use(CollectionBoxViewStoreContext);
  return null;
}

describe("The collection's own 3D store", () => {
  it("keeps the tab's choice under meeplewall:collection-3d, never the game page's key", () => {
    act(() => {
      root.render(<ReadStore />);
    });

    defaultStore?.choose("2d");

    expect(localStorage.getItem(COLLECTION_3D_STORAGE_KEY)).toBe(
      JSON.stringify({ mode: "2d", by: "visitor" })
    );
    expect(localStorage.getItem(BOX_VIEW_STORAGE_KEY)).toBeNull();
  });
});

/** Stubs matchMedia so the queries named match and every other does not. */
function matchOnly(matching: string[]) {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: matching.includes(media),
    media,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}

function sortSelect(): HTMLSelectElement {
  const found = [...container.querySelectorAll("select")].find((select) =>
    [...select.labels].some((label) => label.textContent === "Sort by")
  );
  if (found === undefined) {
    throw new Error("No sort select");
  }

  return found;
}

describe("The collection's 3D wall, as the page changes", () => {
  it("draws the wall again once a new sort has reordered the slots", async () => {
    renderPage();
    await settle();
    const before = wall.redraws;

    act(() => {
      const select = sortSelect();
      const setter = Object.getOwnPropertyDescriptor(
        HTMLSelectElement.prototype,
        "value"
      )?.set;
      setter?.call(select, "year");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(wall.redraws).toBeGreaterThan(before);
  });

  it("draws the wall again as the view resizes, as when a game's pane opens or its divider moves", async () => {
    const observed: { element: Element; callback: () => void }[] = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        readonly #callback: () => void;

        constructor(callback: () => void) {
          this.#callback = callback;
        }

        observe(element: Element) {
          observed.push({ element, callback: this.#callback });
        }

        disconnect() {}
      }
    );
    renderPage();
    await settle();
    const view = container.querySelector("#collection-view");
    const watcher = observed.findLast((entry) => entry.element === view);
    if (watcher === undefined) {
      throw new Error("Nothing watches the view's size");
    }
    const before = wall.redraws;

    act(() => {
      watcher.callback();
    });

    expect(wall.redraws).toBe(before + 1);
  });

  it("places no box again when a refresh hands it equal games", async () => {
    const { rerender } = renderPage();
    await settle();
    drawAll();
    wall.calls.length = 0;

    rerender(ITEMS.map((item) => structuredClone(item)));
    await settle();

    expect(wall.calls).toEqual([]);
  });

  it("asks for covers as CORS images, and draws the file the image shows once it has loaded", async () => {
    const pending = card({
      bggId: 7,
      name: "Azul",
      box: box({ front: { kind: "pending" } }),
    });
    renderPage({ items: [...ITEMS, pending] });
    await waitForPaint();
    const images = [...container.querySelectorAll("img")];
    const cover = images.find((image) => image.src.includes("covers/13"));
    const placeholder = images.find(
      (image) => !image.src.includes("cdn.example.com")
    );

    expect(cover?.crossOrigin).toBe("anonymous");
    expect(placeholder?.getAttribute("crossorigin")).toBeNull();
    expect(wall.mounts).toBe(1);
    expect(wall.placements.size).toBe(0);

    if (cover === undefined) {
      throw new Error("A cover");
    }
    Object.defineProperty(cover, "currentSrc", {
      value: "https://cdn.example.com/covers/13-thumb.webp",
    });
    act(() => {
      cover.dispatchEvent(new Event("load"));
    });

    const slot = cover.parentElement;
    expect(slot && wall.placements.get(slot)?.box.game.covers.front).toBe(
      "https://cdn.example.com/covers/13-thumb.webp"
    );
  });

  it("stays flat under forced colours, hiding the switch and storing nothing", async () => {
    matchOnly(["(forced-colors: active)"]);
    const { inspectDevice, importer } = renderPage();
    await settle();

    expect(wall.mounts).toBe(0);
    expect(importer).not.toHaveBeenCalled();
    expect(inspectDevice).not.toHaveBeenCalled();
    expect(switchButton().hidden).toBe(true);
    expect(wallLine()).toBe("");
    expect(localStorage.getItem(COLLECTION_3D_STORAGE_KEY)).toBeNull();
  });

  it("turns a column box while the pointer is over its card or the name has focus", async () => {
    renderPage();
    await settle();
    const [first] = fronts();
    const link = first?.closest("li")?.querySelector("a");
    if (first === undefined || !link) {
      throw new Error("A column entry's link");
    }

    const before = wall.lifts.length;
    for (const type of ["pointerover", "pointerout"]) {
      act(() => {
        link.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            relatedTarget: document.body,
          })
        );
      });
    }
    expect(wall.lifts.slice(before)).toEqual([
      { element: first, lifted: true },
      { element: first, lifted: false },
    ]);
    act(() => {
      link.focus();
    });

    expect(wall.lifts.at(-1)).toEqual({ element: first, lifted: true });
    expect(wall.placements.get(first)?.box.view).toBe("column");
  });

  it("keeps a grid box lifted while its name has focus, though the pointer leaves", async () => {
    renderPage({ initialQuery: query({ view: "grid" }) });
    await settle();
    const [first] = fronts();
    const link = first?.closest("li")?.querySelector("a");
    if (first === undefined || link === null || link === undefined) {
      throw new Error("A grid link");
    }

    act(() => {
      link.focus();
    });
    act(() => {
      link.dispatchEvent(
        new PointerEvent("pointerover", {
          bubbles: true,
          relatedTarget: document.body,
        })
      );
    });
    act(() => {
      link.dispatchEvent(
        new PointerEvent("pointerout", {
          bubbles: true,
          relatedTarget: document.body,
        })
      );
    });

    expect(wall.lifts.at(-1)).toEqual({ element: first, lifted: true });

    act(() => {
      link.blur();
    });

    expect(wall.lifts.at(-1)).toEqual({ element: first, lifted: false });
  });

  it("reads the card colours from the style once, not on every render", async () => {
    renderPage();
    await settle();
    const readStyle = vi.spyOn(window, "getComputedStyle");

    act(() => {
      const select = sortSelect();
      const setter = Object.getOwnPropertyDescriptor(
        HTMLSelectElement.prototype,
        "value"
      )?.set;
      setter?.call(select, "year");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });

    expect(
      readStyle.mock.calls.filter(
        ([element]) => element === document.documentElement
      )
    ).toEqual([]);
  });

  it("logs an unset card colour once, and lets the loading line go when no box can draw", async () => {
    const consoleError = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    document.documentElement.style.removeProperty(
      SHELF_CARD_TOKENS.owned.background
    );
    renderPage();
    await settle();
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    });

    expect(wall.placements.size).toBe(0);
    expect(
      consoleError.mock.calls.filter(([line]) =>
        String(line).includes(SHELF_CARD_TOKENS.owned.background)
      )
    ).toHaveLength(1);
    expect(wallLine()).toBe("");
  });

  it("takes the ready line out of the tree once it has had time to be said", async () => {
    localStorage.setItem(
      COLLECTION_3D_STORAGE_KEY,
      JSON.stringify({ mode: "2d", by: "visitor" })
    );
    renderPage();
    act(() => {
      switchButton().click();
    });
    await settle();
    // The clock is held from here, so the line's timer is the test's to run.
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    try {
      drawAll();
      expect(wallLine()).toBe(READY_3D_BOXES_LINE);

      act(() => {
        vi.advanceTimersByTime(READY_LINE_CLEAR_MS - 1);
      });
      expect(wallLine()).toBe(READY_3D_BOXES_LINE);
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(wallLine()).toBe("");
    } finally {
      vi.useRealTimers();
    }
  });

  it("waits only on the boxes near the screen before the loading line goes", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    renderPage();
    await settle();
    const [first, second] = fronts();
    if (first === undefined || second === undefined) {
      throw new Error("Two fronts");
    }

    report({
      element: first,
      status: { kind: "failed", reason: "scene-failed" },
    });
    report({ element: second, status: { kind: "waiting", near: true } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1100));
    });
    expect(wallLine()).toBe(LOADING_3D_LINE);

    report({ element: second, status: { kind: "waiting", near: false } });

    expect(wallLine()).toBe("");
  });

  it("lifts a grid box the pointer was already over when the box is placed", async () => {
    renderPage({ initialQuery: query({ view: "grid" }) });
    await waitForPaint();
    const [first] = fronts();
    const link = first?.closest("li")?.querySelector("a");
    if (first === undefined || link === null || link === undefined) {
      throw new Error("A grid link");
    }
    act(() => {
      link.dispatchEvent(
        new PointerEvent("pointerover", {
          bubbles: true,
          relatedTarget: document.body,
        })
      );
    });
    expect(wall.placements.has(first)).toBe(false);
    const before = wall.lifts.length;

    loadImages();

    expect(wall.placements.has(first)).toBe(true);
    expect(wall.lifts.slice(before)).toEqual([
      { element: first, lifted: true },
    ]);
  });

  it("holds the switch's room and the longest line's it may come to show while the view can turn 3D, and announces the ready line in no room", async () => {
    renderPage();
    await settle();
    // `WallLineSizers` and `WallSwitchSizers` hold the rooms, their words drawn by the stylesheet.
    const sizers = [...container.querySelectorAll(`.${wallStyles.lineSizer}`)];
    const switchSizers = [
      ...container.querySelectorAll(`.${wallStyles.switchSizer}`),
    ];

    expect(sizers).toHaveLength(WALL_LINE_SIZERS.length);
    expect(switchSizers).toHaveLength(WALL_SWITCH_LABELS.length);
    for (const sizer of [...sizers, ...switchSizers]) {
      expect(sizer.textContent).toBe("");
    }
    expect(
      container
        .querySelector(`.${wallStyles.switchRoom}`)
        ?.hasAttribute("hidden")
    ).toBe(false);

    act(() => {
      switchButton().click();
    });
    act(() => {
      switchButton().click();
    });
    await settle();
    drawAll();
    const line = [...container.querySelectorAll('p[role="status"]')].find(
      (candidate) => candidate.textContent === READY_3D_BOXES_LINE
    );
    expect(line?.classList.contains(wallStyles.lineAnnounced ?? "")).toBe(true);
  });

  it("gives the no-WebGL line the switch's place, holding no room for a switch or a later line", async () => {
    renderPage({ device: { webgl: false } });
    await settle();

    expect(
      container
        .querySelector(`.${wallStyles.switchRoom}`)
        ?.hasAttribute("hidden")
    ).toBe(true);
    expect(container.querySelectorAll(`.${wallStyles.lineSizer}`)).toHaveLength(
      0
    );
    expect(wallLine()).toBe(NO_WEBGL_LINE);
  });

  it("keeps the row at the switch's height and two lines of its text in every state, so a verdict that drops the switch moves nothing", async () => {
    const stylesheet = readFileSync(
      join(import.meta.dirname, "CollectionWall.module.css"),
      "utf8"
    );
    const rule = (selector: string) =>
      stylesheet.slice(stylesheet.indexOf(`${selector} {`)).split("}")[0] ?? "";

    expect(rule(".controls")).toContain(
      "min-block-size: var(--controls-block);"
    );
    expect(rule(".controls")).toMatch(
      /--controls-block: max\(\s*var\(--switch-room-block\),\s*2 \*\s*var\(--ds-font-size-sm\)/
    );
    expect(rule(".switchRoom")).toContain(
      "min-block-size: var(--switch-room-block);"
    );

    for (const device of [STRONG, { webgl: false } as const]) {
      act(() => {
        root.unmount();
      });
      root = createRoot(container);
      renderPage({ device });
      await settle();
      expect(
        container.querySelectorAll(`.${wallStyles.controls}`)
      ).toHaveLength(1);
    }
  });
});
