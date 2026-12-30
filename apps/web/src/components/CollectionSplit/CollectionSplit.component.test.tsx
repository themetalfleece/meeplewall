// @vitest-environment jsdom

import {
  Activity,
  act,
  type ReactNode,
  StrictMode,
  use,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createRoot, type Root } from "react-dom/client";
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

/** What the router says and does: the route's params and the pushes it is asked for. */
const navigation = vi.hoisted(() => {
  const params: Record<string, string> = {};

  return {
    params,
    push: vi.fn(),
    replace: vi.fn(),
    refresh: vi.fn(),
  };
});

vi.mock("next/navigation", () => ({
  useParams: () => navigation.params,
  // The same object in every render, as the router's own is.
  useRouter: () => navigation,
}));

const { CollectionSplit } = await import("./CollectionSplit.component");
const { CollectionGamePageSkeleton } = await import(
  "./CollectionGamePageSkeleton.component"
);
const { GamePane } = await import("./GamePane.component");
const { GameArrival } = await import("./GameArrival.component");
const { GameSettled } = await import("./GameSettled.component");
const { CLOSE_GAME_LABEL, SHEET_QUERY } = await import(
  "@/components/GameSheet/GameSheet.constants"
);
const { GameOpening } = await import("./GameOpening");
const { SplitStore } = await import("./SplitStore");
const {
  GameOpeningContext,
  HeldNavigationsContext,
  useOpenEntry,
  SplitStoreContext,
} = await import("./CollectionSplit.hooks");
const { HeldNavigations } = await import("@/lib/navigation/held-navigations");
const { SPLIT_STORAGE_KEY } = await import("./CollectionSplit.constants");
const { BoxTravel } = await import("@/components/BoxTravel/BoxTravel");
const { navigationsNoted, noteNavigation, isAnotherStateOnItsWay } =
  await import("@/components/GameSheet/GameSheet.hooks");
const { isLoadingCode, takeOverClosingNavigation } = await import(
  "./CollectionSplit.hooks"
);
const { BoxTravelContext } = await import(
  "@/components/BoxTravel/BoxTravel.hooks"
);

/** jsdom's own cookies, which the store keeps the share in beside storage. */
const JSDOM_COOKIES = {
  read: () => document.cookie,
  write: (assignment: string) => {
    // biome-ignore lint/suspicious/noDocumentCookie: the store's own browser cookie jar writes it this way.
    document.cookie = assignment;
  },
};

/** The room a wide window gives the view, divider and pane: from 0 to 1024 px, the divider 24 px. */
const WIDE_ROOM = { viewLeft: 0, paneRight: 1024, dividerWidth: 24 };
let ROOM = WIDE_ROOM;

let container: HTMLDivElement;
let root: Root;
let store: InstanceType<typeof SplitStore>;
let opening: InstanceType<typeof GameOpening>;
let held: InstanceType<typeof HeldNavigations>;
let travel: InstanceType<typeof BoxTravel>;
let isWide: boolean;

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  navigation.params = { gId: "2-bravo" };
  navigation.push.mockReset();
  navigation.replace.mockReset();
  navigation.refresh.mockReset();
  window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=year");
  localStorage.clear();
  // biome-ignore lint/suspicious/noDocumentCookie: clears the cookie the store's browser jar writes.
  document.cookie = "meeplewall-split=; Max-Age=0; Path=/";
  store = new SplitStore({
    storage: () => localStorage,
    cookies: JSDOM_COOKIES,
  });
  opening = new GameOpening();
  held = new HeldNavigations();
  travel = new BoxTravel();
  isWide = true;
  ROOM = WIDE_ROOM;
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media === SHEET_QUERY && !isWide,
    media,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  // jsdom lays nothing out: every element is shown, and the split has the room of a wide window.
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(() =>
    shownRects()
  );
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      return layoutOf(this);
    }
  );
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
  vi.unstubAllGlobals();
});

/** A list of client rects with one entry, as a shown element has. */
function shownRects(): DOMRectList {
  const rect = new DOMRect(0, 0, 1, 1);

  return Object.assign([rect], {
    item: (index: number) => (index === 0 ? rect : null),
  });
}

/** An empty list of client rects, as an element that does not show has. */
function hiddenRects(): DOMRectList {
  return Object.assign([], { item: () => null });
}

/** Where `element` sits in the wide window `ROOM` describes; the pane is 500 px wide. */
function layoutOf(element: Element): DOMRect {
  if (element.id === "collection-view") {
    return new DOMRect(ROOM.viewLeft, 0, 500, 800);
  }
  if (element.getAttribute("role") === "separator") {
    return new DOMRect(500, 0, ROOM.dividerWidth, 800);
  }
  if (element.hasAttribute("data-game-pane")) {
    return new DOMRect(ROOM.paneRight - 500, 0, 500, 800);
  }

  return new DOMRect(0, 0, 0, 0);
}

/** The collection beside a pane showing `bggId`, wrapped as the layout and the page wrap it. */
function split({
  bggId = 2,
  isPaneShown = true,
  probe = null,
  collectionProbe = null,
  paneChildren = null,
}: {
  /** What the pane holds in place of the game, as the error page's boundary renders. */
  paneChildren?: ReactNode;
  bggId?: number | null;
  isPaneShown?: boolean;
  /** Something more to render in the pane. */
  probe?: ReactNode;
  /** Something more to render beside the collection, for a page with no game open. */
  collectionProbe?: ReactNode;
} = {}) {
  const gamePane =
    bggId === null ? null : (
      <Activity mode={isPaneShown ? "visible" : "hidden"}>
        <GamePane>
          <a href="/u/ann?sort=year">Back to the collection</a>
          <h1 tabIndex={-1} data-pane-title="">
            Game {bggId}
          </h1>
          <a href="/u/ann/g/3-charlie?sort=year" data-game-name="Charlie">
            Next
          </a>
          <input aria-label="Inside the pane" />
          <GameArrival bggId={bggId} />
          {probe}
        </GamePane>
      </Activity>
    );
  const pane =
    paneChildren === null ? gamePane : <GamePane>{paneChildren}</GamePane>;

  return (
    <SplitStoreContext value={store}>
      <GameOpeningContext value={opening}>
        <BoxTravelContext value={travel}>
          <HeldNavigationsContext value={held}>
            <CollectionSplit
              collection={
                <>
                  <input aria-label="Search by name" />
                  <div id="collection-view" tabIndex={-1}>
                    <div data-entry-id="2">
                      <a href="/u/ann/g/2-bravo?sort=year">Bravo</a>
                    </div>
                    <a href="/u/bob/g/2-bravo">Bob's Bravo</a>
                    <a href="/about">About</a>
                  </div>
                  {collectionProbe}
                </>
              }
              pane={pane}
            />
          </HeldNavigationsContext>
        </BoxTravelContext>
      </GameOpeningContext>
    </SplitStoreContext>
  );
}

/** Follows the open game as the collection's browser does. */
function OpenEntry({ openGameId }: { openGameId: number | null }) {
  const viewRef = useRef<HTMLDivElement>(null);
  useOpenEntry({ openGameId, viewRef });

  return <div ref={viewRef} />;
}

function render(options: Parameters<typeof split>[0] = {}) {
  act(() => {
    root.render(split(options));
  });
}

/** The router keeps the closed game's pane hidden, then shows it again, as Back to it does. */
function showAgain() {
  render({ isPaneShown: false });
  render();
}

function divider(): HTMLElement {
  const element = container.querySelector<HTMLElement>('[role="separator"]');
  if (element === null) {
    throw new Error("No divider");
  }

  return element;
}

function pane(): HTMLElement {
  const element = container.querySelector<HTMLElement>("[data-game-pane]");
  if (element === null) {
    throw new Error("No pane");
  }

  return element;
}

function linkNamed(name: string): HTMLAnchorElement {
  const link = [...container.querySelectorAll("a")].find(
    (candidate) => candidate.textContent?.trim() === name
  );
  if (link === undefined) {
    throw new Error(`No link named ${name}`);
  }

  return link;
}

function press({ target, key }: { target: Element; key: string }): boolean {
  const event = new KeyboardEvent("keydown", {
    key,
    bubbles: true,
    cancelable: true,
  });
  act(() => {
    target.dispatchEvent(event);
  });

  return event.defaultPrevented;
}

/** A pointer's click, or with `isByKeyboard` the one Enter gives a link. */
function click({
  target,
  ctrlKey = false,
  isByKeyboard = false,
}: {
  target: Element;
  ctrlKey?: boolean;
  isByKeyboard?: boolean;
}): boolean {
  const event = new MouseEvent("click", {
    bubbles: true,
    cancelable: true,
    button: 0,
    detail: isByKeyboard ? 0 : 1,
    ctrlKey,
  });
  act(() => {
    target.dispatchEvent(event);
  });

  return event.defaultPrevented;
}

function pointer({
  type,
  clientX,
  button = 0,
}: {
  type: string;
  clientX: number;
  button?: number;
}): boolean {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    button,
    clientX,
    pointerId: 1,
  });
  act(() => {
    divider().dispatchEvent(event);
  });

  return event.defaultPrevented;
}

function splitShare(): string {
  const element = container.firstElementChild;
  if (!(element instanceof HTMLElement)) {
    throw new Error("No split");
  }

  return element.style.getPropertyValue("--split-share");
}

function buttonNamed(name: string): HTMLButtonElement {
  const button = [...container.querySelectorAll("button")].find(
    (candidate) => candidate.textContent === name
  );
  if (button === undefined) {
    throw new Error(`No button named ${name}`);
  }

  return button;
}

/** The X in the pane's corner. */
function closeButton(): HTMLButtonElement {
  const button = container.querySelector<HTMLButtonElement>(
    `[data-open] button[aria-label="${CLOSE_GAME_LABEL}"]`
  );
  if (button === null) {
    throw new Error("No button that closes the game");
  }

  return button;
}

/** Fails the router's request for the game on its way; the function returned has it answered. */
async function failNavigation(): Promise<() => void> {
  let answer: (response: Response) => void = () => undefined;
  const request = vi
    .fn<() => Promise<Response>>()
    .mockResolvedValueOnce(new Response("", { status: 500 }))
    .mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      })
    );
  await act(async () => {
    void held.send({
      url: "/u/ann/g/2-bravo?_rsc=x",
      isWholePage: false,
      send: request,
    });
    await Promise.resolve();
  });

  return () => answer(new Response("payload"));
}

describe("CollectionSplit's divider", () => {
  it("is a focusable vertical separator that names and controls the game's pane", () => {
    render();

    expect(divider().tabIndex).toBe(0);
    expect(divider().getAttribute("aria-orientation")).toBe("vertical");
    expect(divider().getAttribute("aria-label")).toBe("Resize the game panel");
    expect(divider().getAttribute("aria-controls")).toBe(pane().id);
    expect(pane().id).not.toBe("");
  });

  it("says the pane's share and the limits the room allows, 30 to 70 of a wide room", () => {
    render();

    expect(divider().getAttribute("aria-valuenow")).toBe("50");
    expect(divider().getAttribute("aria-valuemin")).toBe("42");
    expect(divider().getAttribute("aria-valuemax")).toBe("70");
    expect(divider().getAttribute("aria-valuetext")).toBe("Game panel 50%");
  });

  it("widens the pane 5 points on Left and narrows it 5 on Right, keeping each on the device", () => {
    render();

    expect(press({ target: divider(), key: "ArrowLeft" })).toBe(true);
    expect(divider().getAttribute("aria-valuenow")).toBe("55");
    expect(splitShare()).toBe("55");
    expect(localStorage.getItem(SPLIT_STORAGE_KEY)).toBe("55");
    expect(document.cookie).toContain("meeplewall-split=55");

    press({ target: divider(), key: "ArrowRight" });
    press({ target: divider(), key: "ArrowRight" });

    expect(divider().getAttribute("aria-valuenow")).toBe("45");
    expect(localStorage.getItem(SPLIT_STORAGE_KEY)).toBe("45");
  });

  it("takes the pane to its narrowest on Home and its widest on End", () => {
    render();

    press({ target: divider(), key: "End" });
    expect(divider().getAttribute("aria-valuenow")).toBe("70");

    press({ target: divider(), key: "Home" });
    expect(divider().getAttribute("aria-valuenow")).toBe("42");
    expect(localStorage.getItem(SPLIT_STORAGE_KEY)).toBe("42");
  });

  it("keeps on the device the very share it says, in tenths, at a limit it reaches", () => {
    ROOM = { viewLeft: 0, paneRight: 888, dividerWidth: 24 };
    render();

    press({ target: divider(), key: "Home" });

    expect(divider().getAttribute("aria-valuemin")).toBe("48.7");
    expect(divider().getAttribute("aria-valuenow")).toBe("48.7");
    expect(localStorage.getItem(SPLIT_STORAGE_KEY)).toBe("48.7");
  });

  it("is a plain rule, with nothing to focus or move, where the room leaves the pane no travel", () => {
    ROOM = { viewLeft: 0, paneRight: 624, dividerWidth: 24 };
    render();

    expect(divider().hasAttribute("tabindex")).toBe(false);
    expect(divider().hasAttribute("aria-valuenow")).toBe(false);
    expect(divider().getAttribute("aria-orientation")).toBe("vertical");
  });

  it("moves focus on the divider to the game's title when a resize leaves the pane no travel", () => {
    const observers: Array<() => void> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      }
    );
    render();
    act(() => {
      divider().focus();
    });

    ROOM = { viewLeft: 0, paneRight: 624, dividerWidth: 24 };
    act(() => {
      for (const callback of observers) {
        callback();
      }
    });

    expect(divider().hasAttribute("tabindex")).toBe(false);
    expect(document.activeElement?.textContent).toBe("Game 2");
  });

  it("moves focus on the divider to the game's title when the window narrows to the sheet, where it does not show", () => {
    const observers: Array<() => void> = [];
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(callback: () => void) {
          observers.push(callback);
        }
        observe() {}
        disconnect() {}
      }
    );
    render();
    act(() => {
      divider().focus();
    });

    const hidden = divider();
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (
      this: Element
    ) {
      return this === hidden ? hiddenRects() : shownRects();
    });
    act(() => {
      for (const callback of observers) {
        callback();
      }
    });

    expect(document.activeElement?.textContent).toBe("Game 2");
  });

  it("leaves every other key to the page", () => {
    render();

    expect(press({ target: divider(), key: "ArrowUp" })).toBe(false);
    expect(press({ target: divider(), key: "Enter" })).toBe(false);
    expect(divider().getAttribute("aria-valuenow")).toBe("50");
    expect(localStorage.getItem(SPLIT_STORAGE_KEY)).toBeNull();
  });

  it("follows a drag it captured, selecting no text, and keeps the share once the drag ends", () => {
    const setPointerCapture = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      value: setPointerCapture,
      configurable: true,
    });
    render();

    expect(pointer({ type: "pointerdown", clientX: 512 })).toBe(true);
    expect(setPointerCapture).toHaveBeenCalledWith(1);

    pointer({ type: "pointermove", clientX: 412 });

    expect(divider().getAttribute("aria-valuenow")).toBe("60");
    expect(splitShare()).toBe("60");
    expect(localStorage.getItem(SPLIT_STORAGE_KEY)).toBeNull();

    pointer({ type: "pointerup", clientX: 412 });

    expect(localStorage.getItem(SPLIT_STORAGE_KEY)).toBe("60");
    Reflect.deleteProperty(HTMLElement.prototype, "setPointerCapture");
  });

  it("keeps the drag within the limits", () => {
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      value: vi.fn(),
      configurable: true,
    });
    render();

    pointer({ type: "pointerdown", clientX: 512 });
    pointer({ type: "pointermove", clientX: 0 });

    expect(divider().getAttribute("aria-valuenow")).toBe("70");
    Reflect.deleteProperty(HTMLElement.prototype, "setPointerCapture");
  });

  it("steps the pane 5 points toward the half of the divider clicked, keeping it on the device", () => {
    Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
      value: vi.fn(),
      configurable: true,
    });
    render();

    pointer({ type: "pointerdown", clientX: 505 });
    pointer({ type: "pointermove", clientX: 507 });
    pointer({ type: "pointerup", clientX: 507 });

    expect(divider().getAttribute("aria-valuenow")).toBe("55");
    expect(localStorage.getItem(SPLIT_STORAGE_KEY)).toBe("55");

    pointer({ type: "pointerdown", clientX: 520 });
    pointer({ type: "pointerup", clientX: 520 });

    expect(divider().getAttribute("aria-valuenow")).toBe("50");
    Reflect.deleteProperty(HTMLElement.prototype, "setPointerCapture");
  });

  it("ignores a press of any button but the main one", () => {
    render();

    expect(pointer({ type: "pointerdown", clientX: 512, button: 2 })).toBe(
      false
    );
    pointer({ type: "pointermove", clientX: 412 });

    expect(divider().getAttribute("aria-valuenow")).toBe("50");
  });

  it("opens the pane at the share kept on the device", () => {
    localStorage.setItem(SPLIT_STORAGE_KEY, "62.5");
    render();

    expect(splitShare()).toBe("62.5");
    expect(divider().getAttribute("aria-valuenow")).toBe("62.5");
  });

  it("opens the pane at the default share where storage is blocked", () => {
    store = new SplitStore({
      storage: () => null,
      cookies: { read: () => "", write: () => undefined },
    });
    render();

    expect(splitShare()).toBe("50");
  });
});

describe("CollectionSplit's pane", () => {
  it("marks the pane open while it shows, and not while the router keeps it hidden", () => {
    render();
    expect(pane().hasAttribute("data-open")).toBe(true);

    render({ isPaneShown: false });
    expect(pane().hasAttribute("data-open")).toBe(false);

    render({ isPaneShown: true });
    expect(pane().hasAttribute("data-open")).toBe(true);
  });

  it("closes the game on Escape from anywhere inside the pane, back to the collection in the state the address names", () => {
    render();
    const input = container.querySelector('[aria-label="Inside the pane"]');
    if (input === null) {
      throw new Error("No input in the pane");
    }

    expect(press({ target: input, key: "Escape" })).toBe(true);
    expect(navigation.push).toHaveBeenCalledWith("/u/ann?sort=year", {
      scroll: false,
    });
  });

  it("leaves an Escape that something inside the pane already took", () => {
    render();
    const input = container.querySelector('[aria-label="Inside the pane"]');
    if (input === null) {
      throw new Error("No input in the pane");
    }
    input.addEventListener("keydown", (event) => event.preventDefault());

    press({ target: input, key: "Escape" });

    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("closes the game on Escape with focus outside the pane, as on the collection after Back or on the divider", () => {
    render();

    expect(press({ target: linkNamed("Bravo"), key: "Escape" })).toBe(true);
    expect(navigation.push).toHaveBeenCalledWith("/u/ann?sort=year", {
      scroll: false,
    });

    navigation.push.mockClear();
    showAgain();
    press({ target: divider(), key: "Escape" });
    expect(navigation.push).toHaveBeenCalledOnce();
  });

  it("leaves an Escape outside the pane that was typed into the search or that something already took", () => {
    render();
    const search = container.querySelector('[aria-label="Search by name"]');
    if (search === null) {
      throw new Error("No search");
    }

    expect(press({ target: search, key: "Escape" })).toBe(false);
    linkNamed("Bravo").addEventListener("keydown", (event) =>
      event.preventDefault()
    );
    press({ target: linkNamed("Bravo"), key: "Escape" });

    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("closes the game once on an Escape inside the pane, which the document does not take again", () => {
    render();

    press({ target: linkNamed("Next"), key: "Escape" });

    expect(navigation.push).toHaveBeenCalledOnce();
  });

  it("scrolls the pane back to its top as each game arrives", () => {
    render();
    pane().scrollTop = 300;

    render({ bggId: 3 });

    expect(pane().scrollTop).toBe(0);
  });
});

describe("CollectionSplit's links", () => {
  it("opens a game from the view with the router told not to scroll the page on a wide screen", () => {
    render({ bggId: null });

    expect(click({ target: linkNamed("Bravo") })).toBe(true);
    expect(navigation.push).toHaveBeenCalledWith("/u/ann/g/2-bravo?sort=year", {
      scroll: false,
    });
    expect(opening.source).toBe("view");
  });

  it("opens a game below 1200 px without scrolling the page, its sheet over the collection where the visitor had it", () => {
    isWide = false;
    render({ bggId: null });

    click({ target: linkNamed("Bravo") });

    expect(navigation.push).toHaveBeenCalledWith("/u/ann/g/2-bravo?sort=year", {
      scroll: false,
    });
  });

  it("asks nothing more of the router for a game still on its way once the page has gone from the game's address", () => {
    vi.useFakeTimers();
    try {
      render({ bggId: null });
      click({ target: linkNamed("Bravo") });
      act(() => {
        vi.advanceTimersByTime(1000);
      });

      act(() => {
        root.unmount();
      });
      root = createRoot(container);
      vi.advanceTimersByTime(10_000);

      expect(navigation.refresh).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("follows the pane's links to another game, and back to the collection, without scrolling the page", () => {
    render();

    click({ target: linkNamed("Next") });
    expect(navigation.push).toHaveBeenLastCalledWith(
      "/u/ann/g/3-charlie?sort=year",
      { scroll: false }
    );
    expect(opening.source).toBe("pane");

    click({ target: linkNamed("Back to the collection") });
    expect(navigation.push).toHaveBeenLastCalledWith("/u/ann?sort=year", {
      scroll: false,
    });
  });

  it.each([
    {
      rail: "in the state they were written for",
      current: "",
      kept: "?shelf=wishlist",
    },
    {
      rail: "sorted and in another view since",
      current: "?sort=year&view=grid",
      kept: "?shelf=wishlist&sort=year&view=grid",
    },
    { rail: "filtered since", current: "?q=az", kept: "?q=az" },
  ])(
    "follows the pane's links to another game to the shelf they name with the rail $rail, and closes to the rail's own",
    ({ current, kept }) => {
      render({
        paneChildren: (
          <>
            <nav data-linked-state="">
              <a href="/u/ann?shelf=wishlist">Back to the collection</a>
            </nav>
            <h1 tabIndex={-1}>Game 2</h1>
            <a href="/u/ann/g/3-charlie?shelf=wishlist">Next</a>
            <GameArrival bggId={2} />
          </>
        ),
      });
      held.noteSearch(current);

      click({ target: linkNamed("Next") });
      expect(navigation.push).toHaveBeenLastCalledWith(
        `/u/ann/g/3-charlie${kept}`,
        { scroll: false }
      );

      click({ target: linkNamed("Back to the collection") });
      expect(navigation.push).toHaveBeenLastCalledWith(`/u/ann${current}`, {
        scroll: false,
      });
    }
  );

  it("counts a close by Escape as one navigation, and a second Escape as none", () => {
    render();
    const before = navigationsNoted();

    press({ target: linkNamed("Bravo"), key: "Escape" });
    expect(navigationsNoted()).toBe(before + 1);
    press({ target: linkNamed("Bravo"), key: "Escape" });

    expect(navigationsNoted()).toBe(before + 1);
  });

  it("knows a game's link carries another state than the address until the visitor leaves the collection", () => {
    render();
    held.noteSearch("?sort=weight");

    act(() => {
      container
        .querySelector<HTMLElement>('a[href^="/u/ann/g/3-charlie"]')
        ?.click();
    });
    expect(isAnotherStateOnItsWay()).toBe(true);

    act(() => root.unmount());
    expect(isAnotherStateOnItsWay()).toBe(false);
  });

  it("follows the pane's link with the state a held rail write left in the address just before", () => {
    render();
    const link = linkNamed("Next");
    const event = new MouseEvent("click", { bubbles: true, cancelable: true });
    held.noteSearch("?q=az&sort=year");

    act(() => {
      link.dispatchEvent(event);
    });

    expect(navigation.push).toHaveBeenCalledWith(
      "/u/ann/g/3-charlie?q=az&sort=year",
      { scroll: false }
    );
  });

  it("notes no leaving for the rail's own links, which keep the game open", () => {
    render();
    const leave = vi.spyOn(held, "leave");
    const link = document.createElement("a");
    link.href = "/u/ann?view=grid";
    document.body.append(link);
    // The rail takes the click once the page's own listener has seen it.
    link.addEventListener("click", (event) => event.preventDefault());

    click({ target: link });
    expect(leave).not.toHaveBeenCalled();

    link.href = "/u/bob";
    click({ target: link });
    expect(leave).toHaveBeenCalledWith({ to: "/u/bob", isWaiting: false });
    link.remove();
  });

  it("leaves a modified click, another collection's game and another page to the browser and the router", () => {
    render();

    expect(click({ target: linkNamed("Bravo"), ctrlKey: true })).toBe(false);
    expect(click({ target: linkNamed("Bob's Bravo") })).toBe(false);
    expect(click({ target: linkNamed("About") })).toBe(false);
    expect(navigation.push).not.toHaveBeenCalled();
    expect(opening.source).toBe("load");
  });

  it("moves focus to the title of a closing sheet that Back to its game brings up again, from the entry the sheet covers", () => {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    try {
      render();
      const bravo = linkNamed("Bravo");
      vi.spyOn(bravo, "getBoundingClientRect").mockReturnValue(
        new DOMRect(0, window.innerHeight - 100, 100, 40)
      );
      press({ target: document.body, key: "Escape" });
      act(() => {
        bravo.focus();
      });

      act(() => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });

      expect(pane().hasAttribute("data-game-closing")).toBe(false);
      expect(document.activeElement).toBe(pane().querySelector("h1"));
    } finally {
      document.documentElement.style.removeProperty("--ds-duration-sheet-exit");
    }
  });

  it("closes the sheet at once on Back below 1200 px, with no slide and no travelling box, and slides it up on Forward", async () => {
    isWide = false;
    const root = document.documentElement.style;
    root.setProperty("--ds-duration-sheet-exit", "200ms");
    root.setProperty("--ds-duration-sheet", "320ms");
    root.setProperty("--sheet-shown", "60dvh");
    const animate = vi.fn(() => ({
      playState: "running",
      currentTime: 0,
      cancel: () => undefined,
      commitStyles: () => undefined,
    }));
    Object.defineProperty(HTMLElement.prototype, "animate", {
      value: animate,
      configurable: true,
    });
    const travelBack = vi.spyOn(travel, "travelBack");
    try {
      render();

      window.history.replaceState(null, "", "/u/ann?sort=year");
      act(() => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      render({ isPaneShown: false });

      expect(pane().hasAttribute("data-sheet-closing")).toBe(false);
      expect(pane().style.transform).toBe("");
      expect(pane().hasAttribute("data-open")).toBe(false);
      expect(animate).not.toHaveBeenCalled();
      expect(travelBack).not.toHaveBeenCalled();
      expect(document.querySelector("[data-box-travel-copy]")).toBeNull();
      // Forward comes in a later task than Back.
      await Promise.resolve();

      window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=year");
      act(() => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      render();

      expect(pane().hasAttribute("data-open")).toBe(true);
      expect(animate).toHaveBeenCalledOnce();
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, "animate");
      root.removeProperty("--ds-duration-sheet");
      root.removeProperty("--ds-duration-sheet-exit");
      root.removeProperty("--sheet-shown");
    }
  });

  it("records Back and Forward as history", () => {
    render();

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(opening.source).toBe("history");
  });
});

/** What had focus in each commit's layout effects, before any passive effect runs. */
const focusInCommits: (string | null)[] = [];

/**
 * Records what has focus in the commit it mounts in, after the layout effects of the arriving
 * game's `GameArrival`, an earlier sibling, and before the pane's own.
 */
function FocusInCommit() {
  useLayoutEffect(() => {
    focusInCommits.push(document.activeElement?.textContent ?? null);
  }, []);

  return null;
}

/** Presses Escape on the page in the commit it mounts in, before that commit's effects run. */
function EscapeOnArrival() {
  useLayoutEffect(() => {
    document.body.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        cancelable: true,
      })
    );
  }, []);

  return null;
}

/**
 * The game's page the router lands once `arrival` settles, in place of the skeleton, with an
 * Escape pressed on the very commit it arrives in.
 */
function ArrivingGame({ arrival }: { arrival: Promise<void> }) {
  const [route, setRoute] = useState("here");
  goTo = setRoute;
  if (route !== "there") {
    return null;
  }
  use(arrival);

  return (
    <>
      <GamePane>
        <h1 tabIndex={-1}>Game 2</h1>
      </GamePane>
      <EscapeOnArrival />
    </>
  );
}

/** The error page's heading, which takes focus in a passive effect, as `ErrorPage`'s does. */
function FocusedHeading({ busyAtFocus }: { busyAtFocus: (string | null)[] }) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    busyAtFocus.push(
      headingRef.current
        ?.closest("[data-game-pane]")
        ?.getAttribute("aria-busy") ?? null
    );
    headingRef.current?.focus();
  }, [busyAtFocus]);

  return (
    <h1 ref={headingRef} tabIndex={-1}>
      This game could not be shown
    </h1>
  );
}

/** Moves the probe's route, as the router does inside the pane's transition. */
let goTo: (route: string) => void = () => undefined;

/** A route the router is slow to land: it suspends on `arrival` once moved to `there`. */
function RouteProbe({ arrival }: { arrival: Promise<void> }) {
  const [route, setRoute] = useState("here");
  goTo = setRoute;
  if (route === "there") {
    use(arrival);
  }

  return null;
}

describe("CollectionSplit's travelling box", () => {
  it("sets the box travelling for a game opened from the view with none open, and for no other opening", () => {
    const start = vi.spyOn(travel, "start");
    window.history.replaceState(null, "", "/u/ann?sort=year");
    render({ bggId: null });

    click({ target: linkNamed("Bravo") });
    expect(start).toHaveBeenCalledOnce();
    expect(start).toHaveBeenCalledWith({ link: linkNamed("Bravo"), bggId: 2 });

    window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=year");
    render();
    click({ target: linkNamed("Bravo") });
    click({ target: linkNamed("Next") });
    expect(start).toHaveBeenCalledOnce();
  });

  it("carries the box's look, with nothing travelling, for a game opened from the view in place of another", () => {
    const start = vi.spyOn(travel, "start");
    const carry = vi.spyOn(travel, "carry");
    window.history.replaceState(null, "", "/u/ann/g/1-alpha");
    render();

    click({ target: linkNamed("Bravo") });
    click({ target: linkNamed("Next") });

    expect(carry).toHaveBeenCalledOnce();
    expect(carry).toHaveBeenCalledWith({ link: linkNamed("Bravo"), bggId: 2 });
    expect(start).not.toHaveBeenCalled();
  });

  it.each([
    { where: "beside the collection", isWideHere: true },
    { where: "below 1200 px", isWideHere: false },
  ])(
    "sends no box and slides no sheet for a game a key opens or closes $where, the pane going at once",
    ({ isWideHere }) => {
      isWide = isWideHere;
      const root = document.documentElement.style;
      root.setProperty("--ds-duration-sheet", "320ms");
      root.setProperty("--ds-duration-sheet-exit", "200ms");
      root.setProperty("--sheet-shown", "60dvh");
      const animate = vi.fn();
      Object.defineProperty(HTMLElement.prototype, "animate", {
        value: animate,
        configurable: true,
      });
      const start = vi.spyOn(travel, "start");
      const carry = vi.spyOn(travel, "carry");
      const travelBack = vi.spyOn(travel, "travelBack");
      try {
        window.history.replaceState(null, "", "/u/ann?sort=year");
        render({ bggId: null });
        click({ target: linkNamed("Bravo"), isByKeyboard: true });
        expect(carry).toHaveBeenCalledOnce();
        window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=year");
        render();
        navigation.push.mockClear();

        press({ target: document.body, key: "Escape" });

        expect(start).not.toHaveBeenCalled();
        expect(animate).not.toHaveBeenCalled();
        expect(travelBack).not.toHaveBeenCalled();
        expect(pane().hasAttribute("data-game-closing")).toBe(true);
        expect(pane().hasAttribute("data-sheet-closing")).toBe(false);
        expect(navigation.push).toHaveBeenCalledOnce();

        showAgain();
        navigation.push.mockClear();
        click({
          target: linkNamed("Back to the collection"),
          isByKeyboard: true,
        });
        expect(travelBack).not.toHaveBeenCalled();
        expect(pane().hasAttribute("data-sheet-closing")).toBe(false);
        expect(navigation.push).toHaveBeenCalledOnce();
      } finally {
        Reflect.deleteProperty(HTMLElement.prototype, "animate");
        root.removeProperty("--ds-duration-sheet");
        root.removeProperty("--ds-duration-sheet-exit");
        root.removeProperty("--sheet-shown");
      }
    }
  );

  it("cancels the travel for a link to another game and on Back or Forward", () => {
    const cancel = vi.spyOn(travel, "cancel");
    const travelBack = vi.spyOn(travel, "travelBack");
    render();

    click({ target: linkNamed("Next") });
    expect(cancel).toHaveBeenCalled();
    cancel.mockClear();
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(cancel).toHaveBeenCalled();
    expect(travelBack).not.toHaveBeenCalled();
  });

  it("sends the box back to its entry as the game closes, by its back link", () => {
    const travelBack = vi.spyOn(travel, "travelBack");
    render();

    click({ target: linkNamed("Back to the collection") });
    expect(travelBack).toHaveBeenCalled();
  });

  it("sends the box back at once below 1200 px, as the sheet starts to slide away", () => {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    const travelBack = vi.spyOn(travel, "travelBack");
    render();

    click({ target: linkNamed("Back to the collection") });

    expect(travelBack).toHaveBeenCalled();
    expect(navigation.push).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    document.documentElement.style.removeProperty("--ds-duration-sheet-exit");
    vi.useRealTimers();
  });

  it("starts the sheet's slide out below 1200 px before it marks the pane closing, so the sheet never drops out of the layout first", () => {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    render();
    const watcher = new MutationObserver(() => undefined);
    watcher.observe(pane(), {
      attributeFilter: ["data-game-closing", "data-sheet-closing", "style"],
    });

    click({ target: linkNamed("Back to the collection") });

    const order = watcher.takeRecords().map((record) => record.attributeName);
    watcher.disconnect();
    expect(order.indexOf("data-sheet-closing")).toBeGreaterThanOrEqual(0);
    expect(order.indexOf("data-sheet-closing")).toBeLessThan(
      order.indexOf("data-game-closing")
    );
    expect(order.indexOf("style")).toBeLessThan(
      order.indexOf("data-game-closing")
    );
    act(() => {
      vi.advanceTimersByTime(200);
    });
    document.documentElement.style.removeProperty("--ds-duration-sheet-exit");
    vi.useRealTimers();
  });

  it("cancels the travel once the collection's split leaves the page, and not as it renders again", () => {
    const cancel = vi.spyOn(travel, "cancel");
    render();
    render({ bggId: 3 });
    expect(cancel).not.toHaveBeenCalled();

    act(() => {
      root.unmount();
    });
    root = createRoot(container);

    expect(cancel).toHaveBeenCalled();
  });
});

describe("CollectionSplit's loading", () => {
  it("marks the link followed as loading and dims the pane until the page lands, and marks the pane busy and says which game is on its way, once, until the game arrives, which ends the wait before its title takes focus", async () => {
    let land: () => void = () => undefined;
    const arrival = new Promise<void>((resolve) => {
      land = resolve;
    });
    navigation.push.mockImplementation(() => goTo("there"));
    render({ probe: <RouteProbe arrival={arrival} /> });
    const status = () => container.querySelector('[role="status"]');

    await act(async () => {
      linkNamed("Next").dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail: 1,
        })
      );
    });

    expect(pane().getAttribute("aria-busy")).toBe("true");
    expect(pane().hasAttribute("data-game-navigating")).toBe(true);
    expect(linkNamed("Next").hasAttribute("data-game-loading")).toBe(true);
    expect(status()?.textContent).toBe("Loading Charlie\u2026");

    await act(async () => {
      land();
      await arrival;
    });

    expect(linkNamed("Next").hasAttribute("data-game-loading")).toBe(false);
    // The page has landed; the game itself streams in after it, and the pane waits for it.
    expect(pane().getAttribute("aria-busy")).toBe("true");
    expect(pane().hasAttribute("data-game-navigating")).toBe(false);
    expect(status()?.textContent).toBe("Loading Charlie\u2026");

    // Whether the pane was still marked busy as its title took focus.
    const busyAtFocus: (string | null)[] = [];
    function recordBusy(event: FocusEvent) {
      if (event.target instanceof HTMLHeadingElement) {
        busyAtFocus.push(pane().getAttribute("aria-busy"));
      }
    }
    container.addEventListener("focusin", recordBusy);
    render({ bggId: 3, probe: <RouteProbe arrival={arrival} /> });
    container.removeEventListener("focusin", recordBusy);
    expect(status()?.textContent).toBe("");
    expect(pane().hasAttribute("aria-busy")).toBe(false);
    expect(document.activeElement?.textContent).toBe("Game 3");
    expect(busyAtFocus).toEqual([null]);
  });
});

describe("CollectionSplit's wait ending", () => {
  it("ends the pane's busy wait before the error page's heading in it takes focus", async () => {
    render();
    await act(async () => {
      linkNamed("Next").dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail: 1,
        })
      );
    });
    expect(pane().getAttribute("aria-busy")).toBe("true");
    const busyAtFocus: (string | null)[] = [];

    render({
      paneChildren: (
        <>
          <FocusedHeading busyAtFocus={busyAtFocus} />
          <GameSettled />
        </>
      ),
    });

    expect(document.activeElement?.textContent).toBe(
      "This game could not be shown"
    );
    expect(busyAtFocus).toEqual([null]);
    expect(pane().hasAttribute("aria-busy")).toBe(false);
  });

  it("keeps the pane busy when a game arrives while the router still navigates to another", async () => {
    const arrival = new Promise<void>(() => undefined);
    navigation.push.mockImplementation(() => goTo("there"));
    render({ probe: <RouteProbe arrival={arrival} /> });
    await act(async () => {
      linkNamed("Next").dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail: 1,
        })
      );
    });
    expect(pane().hasAttribute("data-game-navigating")).toBe(true);

    render({ bggId: 4, probe: <RouteProbe arrival={arrival} /> });

    expect(pane().textContent).toContain("Game 4");
    expect(pane().hasAttribute("data-game-navigating")).toBe(true);
    expect(pane().getAttribute("aria-busy")).toBe("true");
  });
});

describe("isLoadingCode", () => {
  function addScript({
    path,
    noModule = false,
  }: {
    path: string;
    noModule?: boolean;
  }) {
    const script = document.createElement("script");
    script.type = "text/plain";
    script.src = path;
    script.toggleAttribute("nomodule", noModule);
    // jsdom does not reflect the attribute.
    Object.defineProperty(script, "noModule", { value: noModule });
    document.head.append(script);
    onTestFinished(() => script.remove());

    return script;
  }

  it("is true from a script of the site's own joining the page until it has come, and never for one no browser here fetches", () => {
    const timings = vi.fn((_name: string): PerformanceEntryList => []);
    vi.stubGlobal("performance", { getEntriesByName: timings });
    addScript({ path: "/_next/static/old.js", noModule: true });
    addScript({ path: "https://example.com/other.js" });
    expect(isLoadingCode()).toBe(false);

    const script = addScript({ path: "/_next/static/game.js" });
    expect(isLoadingCode()).toBe(true);

    timings.mockImplementation((name) =>
      name === script.src
        ? [
            {
              name,
              entryType: "resource",
              startTime: 0,
              duration: 1,
              toJSON: () => null,
            },
          ]
        : []
    );
    expect(isLoadingCode()).toBe(false);
  });

  it("has room for the timings of a large collection's covers, which would hide a script's", () => {
    const setSize = vi.fn();
    vi.stubGlobal("performance", {
      getEntriesByName: () => [],
      setResourceTimingBufferSize: setSize,
      now: () => 0,
    });

    render({ bggId: null });

    expect(setSize).toHaveBeenCalledWith(10_000);
  });
});

describe("CollectionSplit's opening from the collection", () => {
  async function openBravo({ isFocused = false } = {}) {
    window.history.replaceState(null, "", "/u/ann?sort=year");
    const arrival = new Promise<void>(() => undefined);
    navigation.push.mockImplementation(() => goTo("there"));
    render({ bggId: null, collectionProbe: <RouteProbe arrival={arrival} /> });
    linkNamed("Bravo").setAttribute("data-game-name", "Bravo");
    if (isFocused) {
      linkNamed("Bravo").focus();
    }
    await act(async () => {
      linkNamed("Bravo").dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail: 1,
        })
      );
    });
  }

  it("closes the game that arrives on the commit an Escape lands on, below 1200 px, rather than cancelling it, with never two panes shown", async () => {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    try {
      window.history.replaceState(null, "", "/u/ann?sort=year");
      let resolveArrival: () => void = () => undefined;
      const arrival = new Promise<void>((resolve) => {
        resolveArrival = resolve;
      });
      navigation.push.mockImplementation(() => goTo("there"));
      render({
        bggId: null,
        collectionProbe: <ArrivingGame arrival={arrival} />,
      });
      linkNamed("Bravo").setAttribute("data-game-name", "Bravo");
      await act(async () => {
        linkNamed("Bravo").dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            button: 0,
            detail: 1,
          })
        );
      });
      expect(container.querySelectorAll("[data-game-pane]")).toHaveLength(1);

      window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=year");
      await act(async () => {
        resolveArrival();
      });

      expect(navigation.replace).not.toHaveBeenCalled();
      const panes = container.querySelectorAll<HTMLElement>("[data-game-pane]");
      expect(panes).toHaveLength(1);
      expect(panes[0]?.querySelector("h1")?.textContent).toBe("Game 2");
      expect(panes[0]?.hasAttribute("data-game-closing")).toBe(true);
      expect(navigation.push).toHaveBeenLastCalledWith("/u/ann?sort=year", {
        scroll: false,
      });
      expect(container.querySelectorAll("[data-game-pane]")).toHaveLength(1);
    } finally {
      document.documentElement.style.removeProperty("--ds-duration-sheet-exit");
    }
  });

  it("shows the game's pane at once with its page's skeleton, busy, until the page arrives, for the box to land on", async () => {
    await openBravo();

    expect(pane().hasAttribute("data-open")).toBe(true);
    expect(pane().getAttribute("aria-busy")).toBe("true");
    expect(pane().querySelector("[data-box-square]")).not.toBeNull();
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "Loading Bravo\u2026"
    );
  });

  it.each([
    {
      does: "scrolls the page by as much as",
      where: "beside the collection",
      isSheet: false,
    },
    {
      does: "leaves the page, however far",
      where: "under a sheet",
      isSheet: true,
    },
  ])(
    "$does the followed entry moved as a game opens $where",
    async ({ isSheet }) => {
      isWide = !isSheet;
      const scrollTo = vi
        .spyOn(window, "scrollTo")
        .mockImplementation(() => undefined);
      vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
        function (this: Element) {
          if (this.textContent !== "Bravo") {
            return layoutOf(this);
          }
          const isNarrow =
            container.querySelector("[data-game-pane][data-open]") !== null;

          return new DOMRect(0, isNarrow ? 3000 : 300, 100, 20);
        }
      );

      await openBravo();

      expect(scrollTo.mock.calls).toEqual(
        isSheet ? [] : [[{ top: 2700, behavior: "instant" }]]
      );
    }
  );

  it("says in the skeleton's place, and in the status line, why the game could not be loaded, and tries again", async () => {
    const cancelTravel = vi.spyOn(travel, "cancel");
    await openBravo();
    cancelTravel.mockClear();
    const answer = await failNavigation();

    expect(pane().querySelector("[data-box-square]")).toBeNull();
    expect(pane().hasAttribute("aria-busy")).toBe(false);
    expect(pane().hasAttribute("data-game-navigating")).toBe(false);
    expect(cancelTravel).toHaveBeenCalled();
    expect(document.activeElement?.textContent).toBe(
      "This game could not be shown"
    );
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "This game could not be shown. Meeplewall did not answer."
    );

    await act(async () => {
      buttonNamed("Try again").click();
    });
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "Trying again\u2026"
    );
    expect(buttonNamed("Try again").getAttribute("aria-disabled")).toBe("true");

    await act(async () => {
      answer();
    });
    expect(pane().querySelector("[data-box-square]")).not.toBeNull();
    expect(pane().getAttribute("aria-busy")).toBe("true");
  });

  it("gives the failed game up on Close, focus back on the link that opened it", async () => {
    await openBravo({ isFocused: true });
    await failNavigation();

    await act(async () => {
      buttonNamed("Close").click();
    });

    expect(container.querySelector("[data-game-pane]")).toBeNull();
    expect(document.activeElement).toBe(linkNamed("Bravo"));
    expect(navigation.replace).toHaveBeenCalledWith("/u/ann?sort=year", {
      scroll: false,
    });
    expect(held.getSnapshot()).toBeNull();
  });

  it("tells the held requests where the visitor goes: to a game, back to the collection, off it, or by Back and Forward", async () => {
    const leave = vi.spyOn(held, "leave");
    await openBravo();
    expect(leave).toHaveBeenLastCalledWith({
      to: "/u/ann/g/2-bravo?sort=year",
      isWaiting: true,
      linkedSearch: "?sort=year",
    });

    await failNavigation();
    await act(async () => {
      buttonNamed("Close").click();
    });
    expect(leave).toHaveBeenLastCalledWith({
      to: "/u/ann?sort=year",
      isWaiting: false,
    });

    linkNamed("About").addEventListener("click", (event) =>
      event.preventDefault()
    );
    click({ target: linkNamed("About") });
    expect(leave).toHaveBeenLastCalledWith({ to: "/about", isWaiting: false });

    window.history.replaceState(null, "", "/u/ann/g/2-bravo");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(leave).toHaveBeenLastCalledWith({
      to: "/u/ann/g/2-bravo",
      isWaiting: true,
    });
  });

  it("waits for the game its own link opens again only while the pane does not show it, a pane that is closing included", () => {
    const leave = vi.spyOn(held, "leave");
    render();
    click({ target: linkNamed("Bravo") });
    expect(leave).toHaveBeenLastCalledWith({
      to: "/u/ann/g/2-bravo?sort=year",
      isWaiting: false,
      linkedSearch: "?sort=year",
    });
    expect(container.querySelector('[role="status"]')?.textContent).toBe("");

    render({ paneChildren: <p>Its skeleton</p> });
    linkNamed("Bravo").setAttribute("data-game-name", "Bravo");
    click({ target: linkNamed("Bravo") });
    expect(leave).toHaveBeenLastCalledWith({
      to: "/u/ann/g/2-bravo?sort=year",
      isWaiting: true,
      linkedSearch: "?sort=year",
    });
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "Loading Bravo\u2026"
    );
  });

  it("stops saying a game is loading once Back or Forward goes elsewhere", async () => {
    await openBravo();

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });

    expect(container.querySelector('[role="status"]')?.textContent).toBe("");
    expect(container.querySelector("[data-game-pane]")).toBeNull();
  });

  it.each([
    { how: "Escape cancels the game", isFailed: false },
    { how: "a key closes the failed game", isFailed: true },
  ])(
    "takes the skeleton's sheet away at once below 1200 px when $how, with no slide",
    async ({ isFailed }) => {
      isWide = false;
      document.documentElement.style.setProperty(
        "--ds-duration-sheet-exit",
        "200ms"
      );
      const recall = vi.spyOn(travel, "recall");
      const cancel = vi.spyOn(travel, "cancel");
      try {
        await openBravo();
        if (isFailed) {
          await failNavigation();
        }
        cancel.mockClear();

        if (isFailed) {
          click({ target: buttonNamed("Close"), isByKeyboard: true });
        } else {
          press({ target: linkNamed("Bravo"), key: "Escape" });
        }

        expect(container.querySelector("[data-game-pane]")).toBeNull();
        expect(cancel).toHaveBeenCalled();
        expect(recall).not.toHaveBeenCalled();
      } finally {
        document.documentElement.style.removeProperty(
          "--ds-duration-sheet-exit"
        );
      }
    }
  );

  it("slides the failed game's sheet out below 1200 px when a pointer closes it, then takes it away", async () => {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    try {
      await openBravo();
      await failNavigation();

      await act(async () => {
        click({ target: buttonNamed("Close") });
      });

      const leaving = container.querySelector<HTMLElement>("[data-game-pane]");
      expect(leaving?.hasAttribute("data-sheet-closing")).toBe(true);
      expect(leaving?.style.transform).toBe("translateY(100%)");
      expect(container.querySelector('[role="status"]')?.textContent).toBe("");
      await act(async () => {
        vi.advanceTimersByTime(200);
      });
      expect(container.querySelector("[data-game-pane]")).toBeNull();
    } finally {
      document.documentElement.style.removeProperty("--ds-duration-sheet-exit");
    }
  });

  it("scrolls the closed game's entry just into view beside the collection before focus moves to it", () => {
    window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=year");
    render();
    const calls: string[] = [];
    vi.spyOn(window, "scrollTo").mockImplementation(() => {
      calls.push("scroll");
    });
    const entry = container.querySelector<HTMLElement>('[data-entry-id="2"]');
    if (entry === null) {
      throw new Error("No entry");
    }
    vi.spyOn(entry, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 1000, 200, 100)
    );
    const bravo = linkNamed("Bravo");
    const focus = bravo.focus.bind(bravo);
    vi.spyOn(bravo, "focus").mockImplementation((options) => {
      calls.push("focus");
      focus(options);
    });
    container
      .querySelector<HTMLElement>('[aria-label="Inside the pane"]')
      ?.focus();

    press({ target: document.body, key: "Escape" });

    expect(window.scrollTo).toHaveBeenCalledWith({
      top: window.scrollY + 1100 - window.innerHeight,
      behavior: "instant",
    });
    expect(calls).toEqual(["scroll", "focus"]);
    expect(document.activeElement).toBe(bravo);
  });

  describe("a page the opened pane was brought to the window's top of", () => {
    let scrollY = 0;

    /** Opens Bravo beside a page scrolled to 500, its pane 267 px above the window's top. */
    async function openScrolled() {
      scrollY = 500;
      vi.spyOn(window, "scrollY", "get").mockImplementation(() => scrollY);
      vi.spyOn(window, "scrollTo").mockImplementation(
        (options?: ScrollToOptions | number) => {
          if (typeof options === "object" && options.top !== undefined) {
            scrollY = options.top;
          }
        }
      );
      vi.spyOn(
        HTMLElement.prototype,
        "getBoundingClientRect"
      ).mockImplementation(function paneBox(this: HTMLElement) {
        return this.hasAttribute("data-game-pane")
          ? new DOMRect(700, 233 - scrollY, 500, 900)
          : new DOMRect(0, 0, 0, 0);
      });
      window.history.replaceState(null, "", "/u/ann?sort=year");
      navigation.push.mockImplementation(() => {
        window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=year");
      });
      render({ bggId: null, collectionProbe: <OpenEntry openGameId={null} /> });
      await act(async () => {
        linkNamed("Bravo").click();
      });
      render({ collectionProbe: <OpenEntry openGameId={2} /> });
      expect(scrollY).toBe(233);
    }

    it("goes back to where the visitor had it as Escape closes the game that arrived", async () => {
      await openScrolled();

      press({ target: document.body, key: "Escape" });

      expect(scrollY).toBe(500);
    });

    it("goes back to where the visitor had it as Back closes the game", async () => {
      await openScrolled();

      window.history.replaceState(null, "", "/u/ann?sort=year");
      render({ bggId: null, collectionProbe: <OpenEntry openGameId={null} /> });

      expect(scrollY).toBe(500);
    });

    it("goes back there on Back though the visitor has scrolled since", async () => {
      await openScrolled();
      scrollY = 300;

      window.history.replaceState(null, "", "/u/ann?sort=year");
      render({ bggId: null, collectionProbe: <OpenEntry openGameId={null} /> });

      expect(scrollY).toBe(500);
    });

    it("goes back there again when the browser returns to the place it kept, after Back", async () => {
      await openScrolled();
      const frames: FrameRequestCallback[] = [];
      vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
        frames.push(callback)
      );
      window.history.replaceState(null, "", "/u/ann?sort=year");
      render({ bggId: null, collectionProbe: <OpenEntry openGameId={null} /> });

      scrollY = 233;
      frames.shift()?.(0);

      expect(scrollY).toBe(500);
    });

    it("keeps the entry where the visitor has scrolled it to since, as the view widens", async () => {
      await openScrolled();
      scrollY = 300;
      const entry = linkNamed("Bravo").closest("[data-entry-id]");
      vi.spyOn(
        HTMLElement.prototype,
        "getBoundingClientRect"
      ).mockImplementation(function entryBox(this: HTMLElement) {
        const isOpen =
          container.querySelector(
            "[data-game-pane][data-open]:not([data-game-closing])"
          ) !== null;

        return this === entry
          ? new DOMRect(0, (isOpen ? 900 : 700) - scrollY, 100, 20)
          : new DOMRect(0, 0, 0, 0);
      });

      press({ target: document.body, key: "Escape" });

      expect(scrollY).toBe(100);
    });

    it("stays where the visitor scrolled it to since, the entry off the window", async () => {
      await openScrolled();
      scrollY = 300;

      press({ target: document.body, key: "Escape" });

      expect(scrollY).toBe(300);
    });
  });

  it("leaves Escape to a dialog open over the page, so the game stays", () => {
    window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=year");
    render();
    const dialog = document.createElement("dialog");
    dialog.setAttribute("open", "");
    document.body.append(dialog);

    press({ target: dialog, key: "Escape" });
    expect(navigation.push).not.toHaveBeenCalled();

    dialog.remove();
    press({ target: document.body, key: "Escape" });
    expect(navigation.push).toHaveBeenCalledOnce();
  });

  it.each([
    { where: "above the window, the page at its end", top: -267, by: -267 },
    { where: "at the window's top", top: 0, by: null },
  ])(
    "scrolls the page beside the collection just enough that the opening pane meets the window's top, with its top $where",
    async ({ top, by }) => {
      window.scrollTo(0, 0);
      const scrollTo = vi
        .spyOn(window, "scrollTo")
        .mockImplementation(() => {});
      vi.spyOn(
        HTMLElement.prototype,
        "getBoundingClientRect"
      ).mockImplementation(function paneBox(this: HTMLElement) {
        return this.hasAttribute("data-game-pane")
          ? new DOMRect(700, top, 500, 900)
          : new DOMRect(0, 0, 0, 0);
      });

      await openBravo();

      if (by === null) {
        expect(scrollTo).not.toHaveBeenCalled();
      } else {
        expect(scrollTo).toHaveBeenCalledWith({
          top: window.scrollY + by,
          behavior: "instant",
        });
      }
    }
  );

  it.each([
    {
      when: "where the visitor has not scrolled since",
      scrolled: 0,
      back: 500,
    },
    {
      when: "nowhere once the visitor has scrolled since",
      scrolled: 40,
      back: null,
    },
  ])(
    "puts the page back beside the collection when Escape cancels the game in the skeleton's pane, $when",
    async ({ scrolled, back }) => {
      let scrollY = 500;
      vi.spyOn(window, "scrollY", "get").mockImplementation(() => scrollY);
      const scrollTo = vi
        .spyOn(window, "scrollTo")
        .mockImplementation((options?: ScrollToOptions | number) => {
          if (typeof options === "object" && options.top !== undefined) {
            scrollY = options.top;
          }
        });
      vi.spyOn(
        HTMLElement.prototype,
        "getBoundingClientRect"
      ).mockImplementation(function paneBox(this: HTMLElement) {
        return this.hasAttribute("data-game-pane")
          ? new DOMRect(700, -267, 500, 900)
          : new DOMRect(0, 0, 0, 0);
      });
      await openBravo();
      expect(scrollY).toBe(233);
      scrollY += scrolled;
      scrollTo.mockClear();

      press({ target: linkNamed("Bravo"), key: "Escape" });

      if (back === null) {
        expect(scrollTo).not.toHaveBeenCalled();
      } else {
        expect(scrollTo).toHaveBeenCalledWith({
          top: back,
          behavior: "instant",
        });
      }
    }
  );

  it.each([
    {
      when: "a fraction of a pixel above the window's top",
      second: -0.05,
      scrolls: 1,
    },
    { when: "still above the window's top", second: -20, scrolls: 2 },
  ])(
    "puts the page back where the visitor had it on Escape after Strict Mode brings the skeleton's pane to the top twice, the first scroll leaving it $when",
    async ({ second, scrolls }) => {
      let scrollY = 500;
      vi.spyOn(window, "scrollY", "get").mockImplementation(() => scrollY);
      const scrollTo = vi
        .spyOn(window, "scrollTo")
        .mockImplementation((options?: ScrollToOptions | number) => {
          if (typeof options === "object" && options.top !== undefined) {
            scrollY = options.top;
          }
        });
      vi.spyOn(
        HTMLElement.prototype,
        "getBoundingClientRect"
      ).mockImplementation(function paneBox(this: HTMLElement) {
        if (!this.hasAttribute("data-game-pane")) {
          return new DOMRect(0, 0, 0, 0);
        }
        return new DOMRect(700, scrollY === 500 ? -267 : second, 500, 900);
      });
      window.history.replaceState(null, "", "/u/ann?sort=year");
      const arrival = new Promise<void>(() => undefined);
      navigation.push.mockImplementation(() => goTo("there"));
      act(() => {
        root.render(
          <StrictMode>
            {split({
              bggId: null,
              collectionProbe: <RouteProbe arrival={arrival} />,
            })}
          </StrictMode>
        );
      });
      await act(async () => {
        linkNamed("Bravo").dispatchEvent(
          new MouseEvent("click", {
            bubbles: true,
            cancelable: true,
            button: 0,
            detail: 1,
          })
        );
      });
      expect(scrollTo).toHaveBeenCalledTimes(scrolls);
      scrollTo.mockClear();

      press({ target: linkNamed("Bravo"), key: "Escape" });

      expect(scrollTo).toHaveBeenCalledWith({ top: 500, behavior: "instant" });
      expect(scrollY).toBe(500);
    }
  );

  it("scrolls the page beside the collection by the skeleton's pane's top when the pane sits below the window's top with its title's placeholder past the window's foot", async () => {
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function paneBox(this: HTMLElement) {
        if (this.hasAttribute("data-game-pane")) {
          return new DOMRect(700, 120, 500, 900);
        }
        if (this.hasAttribute("data-pane-title")) {
          return new DOMRect(720, window.innerHeight - 20, 400, 60);
        }

        return new DOMRect(0, 0, 0, 0);
      }
    );

    await openBravo();

    expect(scrollTo).toHaveBeenCalledWith({
      top: window.scrollY + 120,
      behavior: "instant",
    });
  });

  /** Lays the pane out `top` px below the window's top, its title's foot at `titleBottom`. */
  function layPane({ top, titleBottom }: { top: number; titleBottom: number }) {
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(
      function paneBox(this: HTMLElement) {
        if (this.hasAttribute("data-game-pane")) {
          return new DOMRect(700, top, 500, 900);
        }
        if (this.tagName === "H1") {
          return new DOMRect(720, titleBottom - 60, 400, 60);
        }

        return new DOMRect(0, 0, 0, 0);
      }
    );
  }

  it("scrolls the page beside the collection by the pane's top when the opening pane sits below the window's top with its title past the window's foot", () => {
    window.history.replaceState(null, "", "/u/ann?sort=year");
    const scrollTo = vi.spyOn(window, "scrollTo").mockImplementation(() => {});
    layPane({ top: 120, titleBottom: window.innerHeight + 40 });
    render({ bggId: null });
    click({ target: linkNamed("Bravo") });

    render({ bggId: 2 });

    expect(scrollTo).toHaveBeenCalledWith({
      top: window.scrollY + 120,
      behavior: "instant",
    });
  });

  it.each([
    {
      how: "on Back or Forward beside the collection",
      wide: true,
      history: true,
    },
    { how: "from the view below 1200 px", wide: false, history: false },
  ])(
    "leaves the page's scroll alone when a game opens $how, with the pane's top above the window",
    ({ wide, history }) => {
      window.history.replaceState(null, "", "/u/ann?sort=year");
      isWide = wide;
      const scrollTo = vi
        .spyOn(window, "scrollTo")
        .mockImplementation(() => {});
      layPane({ top: -267, titleBottom: 200 });
      render({ bggId: null });
      if (history) {
        act(() => {
          window.dispatchEvent(new PopStateEvent("popstate"));
        });
      } else {
        click({ target: linkNamed("Bravo") });
      }

      render({ bggId: 2 });

      expect(scrollTo).not.toHaveBeenCalled();
    }
  );

  it("takes the skeleton's pane away at once when Escape cancels the game", async () => {
    await openBravo();

    press({ target: linkNamed("Bravo"), key: "Escape" });

    expect(container.querySelector("[data-game-pane]")).toBeNull();
  });

  it("shows no skeleton's pane for a game opened in place of another", async () => {
    const arrival = new Promise<void>(() => undefined);
    navigation.push.mockImplementation(() => goTo("there"));
    render({ probe: <RouteProbe arrival={arrival} /> });
    await act(async () => {
      linkNamed("Next").dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail: 1,
        })
      );
    });

    expect(container.querySelectorAll("[data-game-pane]")).toHaveLength(1);
  });

  it("stops saying a game is loading once the visitor closes it while it streams in", async () => {
    const arrival = new Promise<void>((resolve) => resolve());
    navigation.push.mockImplementation(() => goTo("there"));
    render({ probe: <RouteProbe arrival={arrival} /> });
    await act(async () => {
      linkNamed("Next").dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail: 1,
        })
      );
    });
    const status = () => container.querySelector('[role="status"]');
    expect(status()?.textContent).toBe("Loading Charlie\u2026");

    press({ target: linkNamed("Next"), key: "Escape" });

    expect(status()?.textContent).toBe("");
  });

  it("says nothing more of the game on its way when the X closes the one the pane shows", async () => {
    const arrival = new Promise<void>(() => undefined);
    navigation.push.mockImplementation(() => goTo("there"));
    render({ probe: <RouteProbe arrival={arrival} /> });
    await act(async () => {
      linkNamed("Next").dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail: 1,
        })
      );
    });
    const status = () => container.querySelector('[role="status"]');
    expect(status()?.textContent).toBe("Loading Charlie\u2026");

    // The router navigates in a transition of its own, so the close never waits for it.
    navigation.push.mockImplementation(() => undefined);
    click({ target: closeButton() });

    expect(status()?.textContent).toBe("");
  });
});

describe("CollectionSplit's sheet closing", () => {
  /** Starts the sheet's 200 ms slide out by its back link below 1200 px, the clock under the test's hand. */
  function startSlideOut() {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    render();
    click({ target: linkNamed("Back to the collection") });
  }

  afterEach(() => {
    document.documentElement.style.removeProperty("--ds-duration-sheet-exit");
    vi.useRealTimers();
  });

  it("does not close once its slide out ends after Back or Forward moved the page meanwhile", () => {
    startSlideOut();

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
      vi.advanceTimersByTime(200);
    });

    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("stays open, sliding back, when the visitor clicks the closing game's own entry during its slide out", () => {
    startSlideOut();

    click({ target: linkNamed("Bravo") });
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(navigation.push).toHaveBeenCalledOnce();
    expect(navigation.push).toHaveBeenCalledWith("/u/ann/g/2-bravo?sort=year", {
      scroll: false,
    });
    expect(pane().style.transform).toBe("");
  });

  it("closes once its slide out ends when nothing moved the page meanwhile", () => {
    startSlideOut();

    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(navigation.push).toHaveBeenCalledWith("/u/ann?sort=year", {
      scroll: false,
    });
  });
});

describe("CollectionSplit's closing, before the router has the collection", () => {
  // The router's navigation never resolves in these tests, so all that shows is what the close
  // does at once.
  function input(): HTMLElement {
    const element = container.querySelector<HTMLElement>(
      '[aria-label="Inside the pane"]'
    );
    if (element === null) {
      throw new Error("No input in the pane");
    }

    return element;
  }

  afterEach(() => {
    document.documentElement.style.removeProperty("--ds-duration-sheet-exit");
    vi.useRealTimers();
  });

  it("takes the pane away at once beside the collection on its back link or Escape, focus moving from the pane to the game's entry", () => {
    render();
    linkNamed("Back to the collection").focus();

    click({ target: linkNamed("Back to the collection") });

    expect(pane().hasAttribute("data-game-closing")).toBe(true);
    expect(document.activeElement).toBe(linkNamed("Bravo"));
    expect(navigation.push).toHaveBeenCalledWith("/u/ann?sort=year", {
      scroll: false,
    });

    showAgain();
    expect(pane().hasAttribute("data-game-closing")).toBe(false);
    input().focus();
    press({ target: input(), key: "Escape" });

    expect(pane().hasAttribute("data-game-closing")).toBe(true);
    expect(document.activeElement).toBe(linkNamed("Bravo"));
  });

  it("moves focus from the divider, which goes with the pane, and leaves focus on the collection where it is", () => {
    render();
    divider().focus();
    press({ target: divider(), key: "Escape" });
    expect(document.activeElement).toBe(linkNamed("Bravo"));

    showAgain();
    const search = container.querySelector<HTMLElement>(
      '[aria-label="Search by name"]'
    );
    const about = linkNamed("About");
    about.focus();
    press({ target: about, key: "Escape" });

    expect(pane().hasAttribute("data-game-closing")).toBe(true);
    expect(document.activeElement).toBe(about);
    expect(search).not.toBe(document.activeElement);
  });

  it("moves focus to the view where the game's entry does not show", () => {
    window.history.replaceState(null, "", "/u/ann/g/3-charlie?sort=year");
    render({ bggId: 3 });
    input().focus();

    press({ target: input(), key: "Escape" });

    expect(document.activeElement?.id).toBe("collection-view");
  });

  it("closes from the X in the pane's corner as the way back does, focus moving to the entry", () => {
    render();

    click({ target: closeButton() });

    expect(pane().hasAttribute("data-game-closing")).toBe(true);
    expect(document.activeElement).toBe(linkNamed("Bravo"));
    expect(navigation.push).toHaveBeenCalledExactlyOnceWith(
      "/u/ann?sort=year",
      { scroll: false }
    );
  });

  it("slides the sheet out for a press on the X, and closes it with no slide for a key", () => {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    render();

    click({ target: closeButton() });
    expect(pane().style.transform).toBe("translateY(100%)");
    expect(navigation.push).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(navigation.push).toHaveBeenCalledOnce();

    act(() => {
      root.unmount();
    });
    root = createRoot(container);
    navigation.push.mockReset();
    render();
    click({ target: closeButton(), isByKeyboard: true });
    expect(navigation.push).toHaveBeenCalledOnce();
  });

  it("closes once until the router has the collection", () => {
    render();

    press({ target: input(), key: "Escape" });
    press({ target: linkNamed("About"), key: "Escape" });
    click({ target: linkNamed("Back to the collection") });

    expect(navigation.push).toHaveBeenCalledOnce();
  });

  it("slides the sheet out at once below 1200 px, focus moving to the entry, the address following once the slide ends", () => {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    render();
    linkNamed("Back to the collection").focus();

    click({ target: linkNamed("Back to the collection") });

    expect(pane().hasAttribute("data-game-closing")).toBe(true);
    expect(pane().hasAttribute("data-sheet-closing")).toBe(true);
    expect(pane().style.transform).toBe("translateY(100%)");
    expect(document.activeElement).toBe(linkNamed("Bravo"));
    expect(navigation.push).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(navigation.push).toHaveBeenCalledWith("/u/ann?sort=year", {
      scroll: false,
    });
  });

  it("shows the pane again for a game opened while it closes, and for Back or Forward to a game, but not for Back to the collection", () => {
    render();
    press({ target: input(), key: "Escape" });

    click({ target: linkNamed("Bravo") });
    expect(pane().hasAttribute("data-game-closing")).toBe(false);

    press({ target: input(), key: "Escape" });
    window.history.replaceState(null, "", "/u/ann?sort=year");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(pane().hasAttribute("data-game-closing")).toBe(true);

    window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=year");
    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(pane().hasAttribute("data-game-closing")).toBe(false);
  });

  it.each([
    { when: "open", closes: false },
    { when: "closing", closes: true },
  ])(
    "says nothing is loading, and marks nothing busy, after a click on the $when game's own entry settles",
    async ({ closes }) => {
      render();
      if (closes) {
        press({ target: input(), key: "Escape" });
      }
      linkNamed("Bravo").setAttribute("data-game-name", "Bravo");
      await act(async () => {
        click({ target: linkNamed("Bravo") });
      });
      render({ probe: <p>Settled</p> });

      expect(container.querySelector('[role="status"]')?.textContent).toBe("");
      expect(pane().hasAttribute("aria-busy")).toBe(false);
    }
  );

  it("shows the pane again when a navigation to its game lands during a close, its game still in the address", () => {
    render();
    press({ target: input(), key: "Escape" });
    // Rendering again on the close's own way keeps it closing.
    render({ probe: <p>Same game</p> });
    expect(pane().hasAttribute("data-game-closing")).toBe(true);

    // A navigation that keeps the game, as an open of it, overtakes the close and lands.
    noteNavigation();
    window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=name");
    render({ probe: <p>New state</p> });

    expect(pane().hasAttribute("data-game-closing")).toBe(false);
  });

  it("keeps the pane closed beside the collection when the rail writes the collection's state during the close", () => {
    render();
    press({ target: input(), key: "Escape" });

    expect(takeOverClosingNavigation()).toBe(true);
    render({ probe: <p>Rail change</p> });

    expect(pane().hasAttribute("data-game-closing")).toBe(true);
  });

  it("leaves the collection's address to the rail's write below 1200 px, the sheet closing without its own navigation once its slide ends", () => {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    render();
    click({ target: linkNamed("Back to the collection") });

    takeOverClosingNavigation();
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(navigation.push).not.toHaveBeenCalled();
    expect(pane().hasAttribute("data-game-closing")).toBe(true);
  });

  it.each([
    { when: "during its slide out", afterMs: 100, slidesIn: false },
    {
      when: "after its slide out ended, before the collection's address commits",
      afterMs: 220,
      slidesIn: true,
    },
  ])(
    "brings the sheet back up, its close no longer taken over and focus on its title, when the closing game's own entry is clicked $when",
    ({ afterMs, slidesIn }) => {
      isWide = false;
      vi.useFakeTimers();
      const root = document.documentElement.style;
      root.setProperty("--ds-duration-sheet-exit", "200ms");
      root.setProperty("--ds-duration-sheet", "320ms");
      root.setProperty("--sheet-shown", "60dvh");
      const animate = vi.fn(() => ({
        playState: "running",
        currentTime: 0,
        cancel: () => undefined,
        commitStyles: () => undefined,
      }));
      Object.defineProperty(HTMLElement.prototype, "animate", {
        value: animate,
        configurable: true,
      });
      try {
        render();
        click({ target: linkNamed("Back to the collection") });
        act(() => {
          vi.advanceTimersByTime(afterMs);
        });
        animate.mockClear();
        // A rail change took the close over meanwhile.
        pane().setAttribute("data-game-close-taken", "");

        click({ target: linkNamed("Bravo") });

        expect(pane().hasAttribute("data-game-closing")).toBe(false);
        expect(pane().hasAttribute("data-game-close-taken")).toBe(false);
        expect(document.activeElement).toBe(pane().querySelector("h1"));
        expect(pane().hasAttribute("data-sheet-closing")).toBe(false);
        expect(pane().style.transform).toBe("");
        expect(animate.mock.calls.length > 0).toBe(slidesIn);
        act(() => {
          vi.advanceTimersByTime(500);
        });
        expect(pane().hasAttribute("data-game-closing")).toBe(false);
        expect(pane().style.transform).toBe("");
      } finally {
        Reflect.deleteProperty(HTMLElement.prototype, "animate");
        root.removeProperty("--ds-duration-sheet");
        root.removeProperty("--sheet-shown");
      }
    }
  );

  it("keeps a second close's sheet sliding out to its end when the game was opened again during the first", () => {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    render();
    click({ target: linkNamed("Back to the collection") });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    click({ target: linkNamed("Bravo") });
    click({ target: linkNamed("Back to the collection") });

    act(() => {
      vi.advanceTimersByTime(100);
    });

    expect(pane().hasAttribute("data-sheet-closing")).toBe(true);
    expect(pane().style.transform).toBe("translateY(100%)");
    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(navigation.push).toHaveBeenLastCalledWith("/u/ann?sort=year", {
      scroll: false,
    });
  });

  it("closes the sheet on a second close after the closing game's own entry was clicked during its slide out", () => {
    isWide = false;
    vi.useFakeTimers();
    document.documentElement.style.setProperty(
      "--ds-duration-sheet-exit",
      "200ms"
    );
    render();
    click({ target: linkNamed("Back to the collection") });
    act(() => {
      vi.advanceTimersByTime(100);
    });
    click({ target: linkNamed("Bravo") });
    navigation.push.mockClear();

    click({ target: linkNamed("Back to the collection") });
    act(() => {
      vi.advanceTimersByTime(200);
    });

    expect(navigation.push).toHaveBeenCalledWith("/u/ann?sort=year", {
      scroll: false,
    });
  });

  it("sends the box back after the pane has gone, so it aims at where the entry rests", () => {
    render();
    const isClosingAsItAims: boolean[] = [];
    vi.spyOn(travel, "travelBack").mockImplementation(({ leave }) => {
      isClosingAsItAims.push(pane().hasAttribute("data-game-closing"));
      leave();
      isClosingAsItAims.push(pane().hasAttribute("data-game-closing"));
    });

    click({ target: linkNamed("Back to the collection") });

    expect(isClosingAsItAims).toEqual([false, true]);
  });
});

describe("CollectionSplit's Escape while a game loads", () => {
  it("cancels a game still on its way from the collection on Escape, staying on the collection, but not for one typed into the search", async () => {
    window.history.replaceState(null, "", "/u/ann?sort=year");
    const arrival = new Promise<void>(() => undefined);
    const cancel = vi.spyOn(travel, "cancel");
    navigation.push.mockImplementation(() => goTo("there"));
    render({ bggId: null, collectionProbe: <RouteProbe arrival={arrival} /> });
    await act(async () => {
      linkNamed("Bravo").dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail: 1,
        })
      );
    });
    cancel.mockClear();
    const search = container.querySelector('[aria-label="Search by name"]');
    if (search === null) {
      throw new Error("No search");
    }
    press({ target: search, key: "Escape" });
    expect(navigation.replace).not.toHaveBeenCalled();

    expect(press({ target: linkNamed("Bravo"), key: "Escape" })).toBe(true);

    expect(cancel).toHaveBeenCalled();
    expect(navigation.replace).toHaveBeenCalledWith("/u/ann?sort=year", {
      scroll: false,
    });
  });

  it("cancels a game on its way from the open game's pane at once, the open game staying open, unmarked and unannounced, before the router answers", async () => {
    const arrival = new Promise<void>(() => undefined);
    navigation.push.mockImplementation(() => goTo("there"));
    render({ probe: <RouteProbe arrival={arrival} /> });
    const status = () => container.querySelector('[role="status"]');
    await act(async () => {
      linkNamed("Next").dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail: 1,
        })
      );
    });
    expect(pane().getAttribute("aria-busy")).toBe("true");
    navigation.push.mockClear();

    expect(press({ target: linkNamed("Next"), key: "Escape" })).toBe(true);

    expect(pane().hasAttribute("aria-busy")).toBe(false);
    expect(pane().hasAttribute("data-game-closing")).toBe(false);
    expect(linkNamed("Next").hasAttribute("data-game-loading")).toBe(false);
    expect(status()?.textContent).toBe("");
    expect(navigation.push).not.toHaveBeenCalled();
    expect(navigation.replace).toHaveBeenCalledWith(
      "/u/ann/g/2-bravo?sort=year",
      { scroll: false }
    );
  });

  it("says above the open game why another could not be loaded, and keeps the open one on Close", async () => {
    navigation.push.mockImplementation(() => goTo("there"));
    render({ probe: <RouteProbe arrival={new Promise(() => undefined)} /> });
    await act(async () => {
      linkNamed("Next").focus();
      linkNamed("Next").click();
    });
    await failNavigation();

    expect(pane().textContent).toContain("Meeplewall did not answer.");
    expect(pane().textContent).toContain("Game 2");

    await act(async () => {
      buttonNamed("Close").click();
    });

    expect(pane().textContent).not.toContain("Meeplewall did not answer.");
    expect(pane().hasAttribute("data-game-closing")).toBe(false);
    expect(document.activeElement?.textContent).toBe("Game 2");
  });

  it("says it once, above, when the pane already showed a game that had failed", async () => {
    navigation.push.mockImplementation(() => goTo("there"));
    render({
      paneChildren: (
        <>
          <a href="/u/ann/g/3-charlie">Next</a>
          <CollectionGamePageSkeleton />
        </>
      ),
      collectionProbe: <RouteProbe arrival={new Promise(() => undefined)} />,
    });
    await act(async () => {
      linkNamed("Next").click();
    });

    await failNavigation();

    expect(container.querySelectorAll("[data-game-failure]")).toHaveLength(1);
  });

  it("scrolls the pane to its top for the notice above an open game, wherever focus is", async () => {
    navigation.push.mockImplementation(() => goTo("there"));
    render({ probe: <RouteProbe arrival={new Promise(() => undefined)} /> });
    await act(async () => {
      linkNamed("Next").click();
    });
    act(() => {
      container
        .querySelector<HTMLElement>('[aria-label="Search by name"]')
        ?.focus();
    });
    pane().scrollTop = 640;

    await failNavigation();

    expect(pane().scrollTop).toBe(0);
    expect(document.activeElement?.getAttribute("aria-label")).toBe(
      "Search by name"
    );
  });

  it("leaves focus in the open game where it is as Escape cancels another before it failed", async () => {
    navigation.push.mockImplementation(() => goTo("there"));
    render({ probe: <RouteProbe arrival={new Promise(() => undefined)} /> });
    await act(async () => {
      linkNamed("Next").focus();
      linkNamed("Next").click();
    });

    press({ target: linkNamed("Next"), key: "Escape" });

    expect(document.activeElement).toBe(linkNamed("Next"));
  });

  it("clears the status line at once as Escape cancels a game on its way from the collection", async () => {
    window.history.replaceState(null, "", "/u/ann?sort=year");
    const arrival = new Promise<void>(() => undefined);
    navigation.push.mockImplementation(() => goTo("there"));
    render({ bggId: null, collectionProbe: <RouteProbe arrival={arrival} /> });
    const bravo = linkNamed("Bravo");
    bravo.setAttribute("data-game-name", "Bravo");
    await act(async () => {
      bravo.dispatchEvent(
        new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          button: 0,
          detail: 1,
        })
      );
    });
    const status = () => container.querySelector('[role="status"]');
    expect(status()?.textContent).toBe("Loading Bravo\u2026");

    press({ target: bravo, key: "Escape" });

    expect(status()?.textContent).toBe("");
    expect(bravo.hasAttribute("data-game-loading")).toBe(false);
  });

  it("leaves Escape alone on the collection with no game on its way", () => {
    window.history.replaceState(null, "", "/u/ann?sort=year");
    render({ bggId: null });

    expect(press({ target: linkNamed("Bravo"), key: "Escape" })).toBe(false);
    expect(navigation.replace).not.toHaveBeenCalled();
  });
});

describe("CollectionSplit's focus", () => {
  it("moves focus to the game's title once it arrives from the view", () => {
    render({ bggId: null });
    linkNamed("Bravo").focus();
    click({ target: linkNamed("Bravo") });

    render({ bggId: 2 });

    expect(document.activeElement?.textContent).toBe("Game 2");
  });

  it.each(["load", "view"] as const)(
    "moves focus to the game's title from the page's main, where a retry leaves it, in a pane reached by %s",
    (source) => {
      opening.record({ source, focused: null });
      render({ bggId: null });
      container.id = "main-content";
      container.tabIndex = -1;
      container.focus();

      render({ bggId: 2 });

      expect(document.activeElement?.textContent).toBe("Game 2");
    }
  );

  it("moves focus to the next game's title from the pane's own link", () => {
    render();
    linkNamed("Next").focus();
    click({ target: linkNamed("Next") });

    render({ bggId: 3 });

    expect(document.activeElement?.textContent).toBe("Game 3");
  });

  it.each([
    {
      from: "the view, in a pane that mounts with it",
      before: null,
      link: "Bravo",
      bggId: 2,
    },
    { from: "the pane's own Next", before: 2, link: "Next", bggId: 3 },
  ])(
    "moves focus to the arriving game's title in the commit that shows it, from $from",
    ({ before, link, bggId }) => {
      focusInCommits.length = 0;
      render({ bggId: before });
      linkNamed(link).focus();
      click({ target: linkNamed(link) });

      render({ bggId, probe: <FocusInCommit /> });

      expect(focusInCommits).toEqual([`Game ${bggId}`]);
    }
  );

  it("leaves focus where the page put it on a direct load", () => {
    render();

    expect(document.activeElement).toBe(document.body);
  });

  it.each([
    { direction: "Back", where: "on the page itself" },
    { direction: "Forward", where: "in the pane" },
  ])(
    "moves focus to the arriving game's title on $direction beside the collection when it was $where",
    ({ where }) => {
      render();
      if (where === "in the pane") {
        linkNamed("Next").focus();
      }

      act(() => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      render({ bggId: 3 });

      expect(document.activeElement?.textContent).toBe("Game 3");
    }
  );

  it.each(["Back", "Forward"])(
    "leaves focus on what still shows outside the pane on %s beside the collection",
    () => {
      render();
      linkNamed("Bravo").focus();

      act(() => {
        window.dispatchEvent(new PopStateEvent("popstate"));
      });
      render({ bggId: 3 });

      expect(document.activeElement?.textContent).toBe("Bravo");
    }
  );

  it("moves focus to the game's title on Back or Forward from something the page no longer shows", () => {
    render();
    linkNamed("Bravo").focus();
    // The view goes from the page, as a hidden part of it would, so nothing in it has a box.
    vi.spyOn(Element.prototype, "getClientRects").mockImplementation(
      function hiddenCollectionRects(this: Element) {
        const rect = new DOMRect(0, 0, 1, 1);
        const rects = this.closest("#collection-view") === null ? [rect] : [];
        return Object.assign(rects, {
          item: (index: number) => rects[index] ?? null,
        });
      }
    );

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    render({ bggId: 3 });

    expect(document.activeElement?.textContent).toBe("Game 3");
  });

  it("moves focus to the game's title on Back or Forward from something kept in the layout but hidden", () => {
    render();
    linkNamed("Bravo").focus();
    linkNamed("Bravo").style.visibility = "hidden";

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    render({ bggId: 3 });

    expect(document.activeElement?.textContent).toBe("Game 3");
  });

  it("leaves focus on the collection behind the sheet on Back or Forward below 1200 px, where it still shows", () => {
    isWide = false;
    render();
    linkNamed("Bravo").focus();

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    render({ bggId: 3 });

    expect(document.activeElement?.textContent).toBe("Bravo");
  });

  it("moves focus to the game's title on Back or Forward below 1200 px from something the sheet covers", () => {
    isWide = false;
    render();
    const bravo = linkNamed("Bravo");
    bravo.focus();
    vi.spyOn(bravo, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, window.innerHeight - 100, 100, 40)
    );

    act(() => {
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    render({ bggId: 3 });

    expect(document.activeElement?.textContent).toBe("Game 3");
  });

  it("leaves focus that the visitor moved elsewhere while the game loaded", () => {
    render({ bggId: null });
    linkNamed("Bravo").focus();
    click({ target: linkNamed("Bravo") });
    const search = container.querySelector<HTMLElement>(
      '[aria-label="Search by name"]'
    );
    act(() => {
      search?.focus();
    });

    render({ bggId: 2 });

    expect(document.activeElement).toBe(search);
  });
});
