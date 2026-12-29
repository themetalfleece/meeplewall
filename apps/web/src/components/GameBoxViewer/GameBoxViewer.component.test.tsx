// @vitest-environment jsdom

import {
  Activity,
  act,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
import { createRoot, hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { GameBoxProps } from "@meeplewall/renderer/GameBox/types";
import type { ViewKey } from "@meeplewall/renderer/types";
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
import { SHEET_QUERY } from "@/components/GameSheet/GameSheet.constants";
import {
  forgetSharedSlowVerdicts,
  isSharedSlowVerdict,
  noteRenderersOverlap,
  slideSheetIn,
} from "@/components/GameSheet/GameSheet.hooks";
import { FORCED_COLORS_QUERY } from "@/lib/display/forced-colors";
import type { GameBoxView } from "@/lib/game/game-view";
import { drawnTextsOf } from "@/test/drawn-texts";
import { BoxViewStore } from "./BoxViewStore";
import { GameBoxLoader } from "./GameBoxLoader";
import { cardFontSizes } from "./GameBoxViewer.data";
import type { DeviceCheck, GameBoxViewerProps } from "./GameBoxViewer.types";

/** The clock's own timer, which a test's fake clock replaces. */
const realSetTimeout = globalThis.setTimeout;

/**
 * Stands in for the scheme's media query. `dispatchEvent` calls the listeners in one go, as a
 * script's dispatch does; `changeAsBrowser` lets the microtasks run after each listener, as the
 * browser does for its own change event, so React re-renders for the first listener before the
 * next one runs.
 */
class SchemeQuery extends EventTarget {
  readonly #listeners = new Set<EventListenerOrEventListenerObject>();

  override addEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null
  ): void {
    if (listener !== null) {
      this.#listeners.add(listener);
    }
    super.addEventListener(type, listener);
  }

  override removeEventListener(
    type: string,
    listener: EventListenerOrEventListenerObject | null
  ): void {
    if (listener !== null) {
      this.#listeners.delete(listener);
    }
    super.removeEventListener(type, listener);
  }

  async changeAsBrowser(): Promise<void> {
    const event = new Event("change");
    for (const listener of [...this.#listeners]) {
      // A listener removed by an earlier one is not called, as in the browser.
      if (!this.#listeners.has(listener)) {
        continue;
      }
      if (typeof listener === "function") {
        listener(event);
      } else {
        listener.handleEvent(event);
      }
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
}

const mocks = vi.hoisted(() => {
  const mounts: GameBoxProps[] = [];
  const afterCommit: { run: (() => void) | null } = { run: null };
  return {
    refresh: vi.fn(),
    logError: vi.fn(),
    step: vi.fn<(action: ViewKey) => void>(),
    restartSwing: vi.fn<() => void>(),
    mounts,
    afterCommit,
  };
});

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: mocks.refresh }),
}));

vi.mock("@/lib/errors/logger.client", () => ({
  logError: mocks.logError,
  logWarn: vi.fn(),
}));

// Stands in for the WebGL box: records what it was given and renders a focusable canvas, as the
// renderer does, and its ref steps the view through `mocks.step`. Chromium fires blur and focusout
// when the focused canvas leaves the page, which jsdom does not, so the fake fires them just
// before React removes it. `mocks.afterCommit.run` runs in each commit that renders it, before the
// viewer's effects, as an event the browser dispatches between a commit and its effects would.
function FakeGameBox(props: GameBoxProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  mocks.mounts.push(props);
  useImperativeHandle(
    props.ref,
    () => ({ step: mocks.step, restartSwing: mocks.restartSwing }),
    []
  );

  useLayoutEffect(() => {
    mocks.afterCommit.run?.();
  });

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    return () => {
      if (canvas !== null && canvas === document.activeElement) {
        canvas.blur();
      }
    };
  }, []);

  return (
    <div className={props.className} data-fake-box="">
      <canvas ref={canvasRef} tabIndex={0} />
    </div>
  );
}

const { GameBoxViewer } = await import("./GameBoxViewer.component");
const { BoxViewStoreContext, GameBoxLoaderContext } = await import(
  "./GameBoxViewer.hooks"
);
const { BoxTravel } = await import("@/components/BoxTravel/BoxTravel");
const { BoxTravelContext } = await import(
  "@/components/BoxTravel/BoxTravel.hooks"
);
const constants = await import("./GameBoxViewer.constants");
const { default: styles } = await import("./GameBoxViewer.module.css");

const STRONG: DeviceCheck = { webgl: true, weak: false };

const BOX: GameBoxView = {
  shape: { kind: "box" },
  size: { width: 221, height: 296, depth: 70 },
  sizeEstimated: false,
  front: {
    kind: "cover",
    url: "https://cdn.example.com/covers/13.webp",
    aspect: 1024 / 768,
    srcSet: undefined,
  },
  frontAspect: 296 / 221,
  sideColor: "#aa3322",
  edgeColor: "#221100",
};

const TOKENS: Record<string, string> = {
  "--ds-box-scene": "#fff1ec",
  "--ds-accent": "#c4473d",
  "--ds-on-accent": "#ffffff",
  "--ds-shelf-wishlist": "#ffd36b",
  "--ds-on-shelf-wishlist": "#2a2633",
  "--ds-font-title-card": "Comfortaa, sans-serif",
};

let container: HTMLDivElement;
let root: Root;
let store: BoxViewStore;
let loader: GameBoxLoader;
let scheme: SchemeQuery;
let travel: InstanceType<typeof BoxTravel>;

function createStore(device: DeviceCheck = STRONG): BoxViewStore {
  return new BoxViewStore({
    storage: () => localStorage,
    inspectDevice: () => device,
  });
}

function viewer(overrides: Partial<GameBoxViewerProps> = {}) {
  return (
    <BoxViewStoreContext value={store}>
      <GameBoxLoaderContext value={loader}>
        <BoxTravelContext value={travel}>
          <GameBoxViewer
            bggId={13}
            box={BOX}
            name="CATAN"
            year={1995}
            cardShelf={null}
            {...overrides}
          />
        </BoxTravelContext>
      </GameBoxLoaderContext>
    </BoxViewStoreContext>
  );
}

/** Makes the window as narrow as a phone's, where a collection's game opens as a sheet. */
function stubSheetScreen() {
  vi.stubGlobal("matchMedia", (media: string) =>
    media === SHEET_QUERY
      ? { matches: true, addEventListener() {}, removeEventListener() {} }
      : scheme
  );
}

function render(overrides: Partial<GameBoxViewerProps> = {}) {
  act(() => root.render(viewer(overrides)));
}

function switchButton(): HTMLButtonElement | null {
  return container.querySelector("button");
}

function fakeBox(): Element | null {
  return container.querySelector("[data-fake-box]");
}

function lastMount(): GameBoxProps {
  const mount = mocks.mounts.at(-1);
  if (mount === undefined) {
    throw new Error("The 3D box was never rendered");
  }
  return mount;
}

function storedChoice(): unknown {
  const raw = localStorage.getItem(constants.BOX_VIEW_STORAGE_KEY);
  return raw === null ? null : JSON.parse(raw);
}

/** Stores the visitor's choice of the flat cover as another tab does, and tells this one. */
function chooseFlatInAnotherTab(): void {
  const value = JSON.stringify({ mode: "2d", by: "visitor" });
  localStorage.setItem(constants.BOX_VIEW_STORAGE_KEY, value);
  window.dispatchEvent(
    new StorageEvent("storage", {
      key: constants.BOX_VIEW_STORAGE_KEY,
      newValue: value,
    })
  );
}

/** The line under the box as it shows, whether set quietly or in the live region. */
function shownLine(): string {
  return (
    container.querySelector('[role="status"]')?.parentElement?.textContent ?? ""
  );
}

/** What the line's live region holds, which a screen reader announces as it changes. */
function announcedLine(): string {
  return container.querySelector('[role="status"]')?.textContent ?? "";
}

function flatImage(): HTMLImageElement | null {
  return container.querySelector("img");
}

function boxCanvas(): HTMLCanvasElement {
  const canvas = container.querySelector("[data-fake-box] canvas");
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error("No 3D box canvas");
  }
  return canvas;
}

/**
 * Puts the viewer's stylesheet in the page under the class names the module gives, so the line's
 * computed style follows it. jsdom cascades declarations but runs no transition.
 */
function addViewerStyles(): HTMLStyleElement {
  // jsdom's URL replaces Node's, so the path is joined rather than resolved from the module's URL.
  const source = readFileSync(
    join(import.meta.dirname, "GameBoxViewer.module.css"),
    "utf8"
  );
  const style = document.createElement("style");
  style.textContent = source.replaceAll(
    /\.([a-zA-Z][\w-]*)/g,
    (selector, name: string) => `.${styles[name] ?? selector.slice(1)}`
  );
  document.head.append(style);
  return style;
}

/** Waits out the import, then the task its box is handed on in, under a test's fake clock too. */
async function settle() {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
    await new Promise((resolve) => realSetTimeout(resolve, 0));
    if (vi.isFakeTimers()) {
      await vi.advanceTimersByTimeAsync(0);
    }
  });
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  travel = new BoxTravel();
  scheme = new SchemeQuery();
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => scheme)
  );
  for (const [token, value] of Object.entries(TOKENS)) {
    document.documentElement.style.setProperty(token, value);
  }
  localStorage.clear();
  store = createStore();
  loader = new GameBoxLoader({
    importGameBox: () => Promise.resolve(FakeGameBox),
    loaded: FakeGameBox,
  });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  forgetSharedSlowVerdicts();
  act(() => root.unmount());
  container.remove();
  document.documentElement.removeAttribute("style");
  vi.unstubAllGlobals();
  vi.useRealTimers();
  mocks.refresh.mockReset();
  mocks.logError.mockReset();
  mocks.step.mockReset();
  mocks.mounts.length = 0;
  mocks.afterCommit.run = null;
});

describe("GameBoxViewer on the server", () => {
  it("renders the flat cover with alt text naming the game, and no 3D box or switch yet", () => {
    const html = renderToString(viewer());

    expect(html).toContain('alt="CATAN box cover"');
    expect(html).toContain('src="https://cdn.example.com/covers/13.webp"');
    expect(html).toContain('fetchPriority="high"');
    expect(html).not.toContain("decoding=");
    expect(html).not.toContain("data-fake-box");
    expect(html).toMatch(/<button[^>]*hidden=""/);
  });

  it("puts none of the box's lines or switch labels in its HTML, as text or in an attribute, since a crawler would read them as the page's", () => {
    const server = document.createElement("div");
    server.innerHTML = renderToString(viewer());

    // The rooms the lines and labels hold are there, with nothing in them.
    expect(server.querySelectorAll(`.${styles.lineSizer}`)).toHaveLength(
      constants.FLAT_LINES.length
    );
    expect(server.querySelectorAll(`.${styles.switchSizer}`)).toHaveLength(
      constants.SWITCH_LABELS.length
    );
    const attributes = [...server.querySelectorAll("*")].flatMap((element) =>
      [...element.attributes].map((attribute) => attribute.value)
    );
    for (const words of [...constants.FLAT_LINES, ...constants.SWITCH_LABELS]) {
      expect(server.textContent).not.toContain(words);
      for (const value of attributes) {
        expect(value).not.toContain(words);
      }
    }
  });

  it("names its game on its stage and marks its square and its flat front, where a travelling box lands and hands over", () => {
    render();

    const stage = container.querySelector('[data-box-stage="13"]');
    const square = stage?.querySelector("[data-box-square]");
    expect(square?.querySelector("[data-box-front] img")).toBe(flatImage());
  });

  it("asks for the cover with CORS, as the 3D box's texture does, and the same-origin placeholder without", () => {
    const server = document.createElement("div");
    server.innerHTML = renderToString(viewer());
    expect(server.querySelector("img")?.getAttribute("crossorigin")).toBe(
      "anonymous"
    );

    server.innerHTML = renderToString(
      viewer({ box: { ...BOX, front: { kind: "pending" } } })
    );
    expect(server.querySelector("img")?.hasAttribute("crossorigin")).toBe(
      false
    );
  });

  it("renders a pouch's cutout flat, named as its cover, in a frame at its outline's proportions, while its cover is still processed", () => {
    const server = document.createElement("div");
    server.innerHTML = renderToString(
      viewer({
        box: {
          ...BOX,
          shape: {
            kind: "pouch",
            cutout: "https://cdn.example.com/cut.webp",
            outline: {
              aspect: 1.8,
              points: [
                [0.1, 0],
                [0.9, 0],
                [1, 1],
              ],
            },
          },
          front: { kind: "pending" },
          frontAspect: 1.8,
        },
      })
    );

    const image = server.querySelector("img");
    expect(image?.getAttribute("src")).toBe("https://cdn.example.com/cut.webp");
    expect(image?.getAttribute("alt")).toBe("CATAN box cover");
    expect(image?.getAttribute("crossorigin")).toBe("anonymous");
    expect(image?.parentElement?.getAttribute("style")).toBe(
      "width:min(60cqw, (100cqh - 24px) * 1.8);height:calc(min(60cqw, (100cqh - 24px) * 1.8) / 1.8)"
    );
  });

  it("renders a title card's name and year as real text", () => {
    const html = renderToString(
      viewer({ box: { ...BOX, front: { kind: "card" } } })
    );

    expect(html).toContain(">CATAN</span>");
    expect(html).toContain(">1995</span>");
    expect(html).not.toContain("<img");
  });

  it("sizes the title card's name and year to fit the card whole, in the card's own units, as a travelling copy of an entry's front lands, never breaking a word", () => {
    const server = document.createElement("div");
    server.innerHTML = renderToString(
      viewer({ box: { ...BOX, front: { kind: "card" } } })
    );

    const [name, year] = [
      ...(server.querySelector('[role="img"]')?.querySelectorAll("span") ?? []),
    ];
    expect(name?.getAttribute("style")).toBe(
      `font-size:${cardFontSizes({ name: "CATAN", year: 1995 }).front.name}`
    );
    expect(year?.getAttribute("style")).toBe(
      `font-size:${cardFontSizes({ name: "CATAN", year: 1995 }).front.year}`
    );
  });

  it("names the title card once, as the cover's alt does, and hides its text from assistive technology", () => {
    const server = document.createElement("div");
    server.innerHTML = renderToString(
      viewer({ box: { ...BOX, front: { kind: "card" } } })
    );

    const card = server.querySelector('[role="img"]');
    expect(card?.getAttribute("aria-label")).toBe("CATAN box cover");
    const texts = [...(card?.querySelectorAll("span") ?? [])];
    expect(texts.map((text) => text.textContent)).toEqual(["CATAN", "1995"]);
    for (const text of texts) {
      expect(text.getAttribute("aria-hidden")).toBe("true");
    }
  });
});

describe("GameBoxViewer", () => {
  it("swaps in the 3D box once the check passes, focusable, named and describing its keys", () => {
    render();

    expect(fakeBox()).not.toBeNull();
    const { options } = lastMount();
    expect(options?.keyboard).toEqual({
      label: "CATAN box",
      description: constants.BOX_KEYS_DESCRIPTION,
      className: expect.any(String),
    });
    expect(options?.background).toBe("#fff1ec");
    expect(options?.titleCardFont).toBe("Comfortaa, sans-serif");
    expect(options?.onSlow).toBeTypeOf("function");
  });

  it("shows no switch while 3D the check chose loads quietly, so a fast load never flashes Cancel 3D", () => {
    render();

    expect(fakeBox()?.closest("[inert]")).not.toBeNull();
    expect(switchButton()?.hidden).toBe(true);
    expect(switchButton()?.textContent).toBe("");

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(switchButton()?.hidden).toBe(false);
    expect(switchButton()?.textContent).toBe(constants.SHOW_FLAT_LABEL);
  });

  it("keeps the 3D box out of the tab order until it shows", () => {
    render();
    expect(fakeBox()?.closest("[inert]")).not.toBeNull();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(fakeBox()?.closest("[inert]")).toBeNull();
  });

  it("moves focus to the new box once it shows when a scheme change remounts the focused box", async () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    const oldCanvas = boxCanvas();
    act(() => oldCanvas.focus());
    const mountsBefore = mocks.mounts.length;

    document.documentElement.style.setProperty("--ds-box-scene", "#1d1a22");
    // Outside act, so React re-renders between the listeners as it does in the browser.
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
    try {
      await scheme.changeAsBrowser();
    } finally {
      Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    }

    expect(lastMount().options?.background).toBe("#1d1a22");
    expect(mocks.mounts.length).toBeGreaterThan(mountsBefore);
    expect(boxCanvas()).not.toBe(oldCanvas);
    expect(document.activeElement).toBe(document.body);

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(document.activeElement).toBe(boxCanvas());
  });

  it("moves focus to the newest box when the scheme changes again after the remounted box shows but before it takes focus", async () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    act(() => boxCanvas().focus());
    document.documentElement.style.setProperty("--ds-box-scene", "#1d1a22");
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
    try {
      await scheme.changeAsBrowser();
    } finally {
      Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    }
    expect(document.activeElement).toBe(document.body);

    // The second change lands in the commit that reveals the dark box, before its effects run.
    mocks.afterCommit.run = () => {
      if (fakeBox()?.closest("[inert]") !== null) {
        return;
      }
      mocks.afterCommit.run = null;
      document.documentElement.style.setProperty("--ds-box-scene", "#fff1ec");
      scheme.dispatchEvent(new Event("change"));
    };
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(mocks.afterCommit.run).toBeNull();
    expect(lastMount().options?.background).toBe("#fff1ec");
    expect(fakeBox()?.closest("[inert]")).not.toBeNull();
    expect(document.activeElement).toBe(document.body);

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(fakeBox()?.closest("[inert]")).toBeNull();
    expect(document.activeElement).toBe(boxCanvas());
  });

  it.each(["scene-failed", "context-lost"] as const)(
    "moves focus to the switch when the box a scheme change remounted from focus fails with %s",
    async (reason) => {
      render();
      act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
      act(() => boxCanvas().focus());

      document.documentElement.style.setProperty("--ds-box-scene", "#1d1a22");
      Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
      try {
        await scheme.changeAsBrowser();
      } finally {
        Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
      }
      expect(document.activeElement).toBe(document.body);

      act(() => lastMount().options?.onFailure?.(reason));

      expect(fakeBox()).toBeNull();
      expect(document.activeElement).toBe(switchButton());
    }
  );

  it("leaves focus where the visitor put it when the box a scheme change remounted fails, and once it shows again", async () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    act(() => boxCanvas().focus());
    document.documentElement.style.setProperty("--ds-box-scene", "#1d1a22");
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
    try {
      await scheme.changeAsBrowser();
    } finally {
      Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    }
    const elsewhere = document.createElement("button");
    document.body.append(elsewhere);
    act(() => elsewhere.focus());

    act(() => lastMount().options?.onFailure?.("scene-failed"));
    expect(document.activeElement).toBe(elsewhere);
    act(() => switchButton()?.click());
    act(() => elsewhere.blur());
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(fakeBox()?.closest("[inert]")).toBeNull();
    expect(document.activeElement).toBe(document.body);
    elsewhere.remove();
  });

  it("leaves focus where it is when a scheme change remounts a box that did not have it", () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    document.documentElement.style.setProperty("--ds-box-scene", "#1d1a22");
    act(() => {
      scheme.dispatchEvent(new Event("change"));
    });
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(document.activeElement).toBe(document.body);
  });

  it("waits for its own load when the scheme flips back before the box between loaded, then moves focus back to it", async () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    act(() => boxCanvas().focus());
    const flat = flatImage()?.parentElement;

    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", false);
    try {
      document.documentElement.style.setProperty("--ds-box-scene", "#1d1a22");
      await scheme.changeAsBrowser();
      document.documentElement.style.setProperty("--ds-box-scene", "#fff1ec");
      await scheme.changeAsBrowser();
    } finally {
      Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    }

    expect(lastMount().options?.background).toBe("#fff1ec");
    expect(fakeBox()?.closest("[inert]")).not.toBeNull();
    expect(container.querySelector("fieldset")).toBeNull();
    expect(flat?.getAttribute("aria-hidden")).toBe("false");
    expect(document.activeElement).toBe(document.body);

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(fakeBox()?.closest("[inert]")).toBeNull();
    expect(container.querySelector("fieldset")).not.toBeNull();
    expect(flat?.getAttribute("aria-hidden")).toBe("true");
    expect(document.activeElement).toBe(boxCanvas());
  });

  it("keeps the flat cover shown under the 3D box until its textures load", () => {
    render();
    const flat = flatImage()?.parentElement;
    expect(flat?.getAttribute("aria-hidden")).toBe("false");

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(flat?.getAttribute("aria-hidden")).toBe("true");
  });

  it("shows the flat cover again when a hidden pane's viewer shows, until its remounted box loads", () => {
    act(() => root.render(<Activity mode="visible">{viewer()}</Activity>));
    const flat = flatImage()?.parentElement;
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(flat?.getAttribute("aria-hidden")).toBe("true");

    // Another game takes the pane's place, and this one comes back later, as Previous and Next do.
    act(() => root.render(<Activity mode="hidden">{viewer()}</Activity>));
    act(() => root.render(<Activity mode="visible">{viewer()}</Activity>));

    expect(flat?.getAttribute("aria-hidden")).toBe("false");
    expect(fakeBox()?.closest("[inert]")).not.toBeNull();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(flat?.getAttribute("aria-hidden")).toBe("true");
  });

  it("falls back to the flat cover with a line and Try 3D when the box's front fails to load", () => {
    render();
    const flat = flatImage()?.parentElement;

    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["front"] }));

    expect(flat?.getAttribute("aria-hidden")).toBe("false");
    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.COVER_FAILED_LINE);
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(storedChoice()).toBeNull();
  });

  it("tries the box again, remounted and still measured, when the visitor presses Try 3D after its front failed", () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["front"] }));
    const button = switchButton();
    act(() => button?.focus());
    const mountsBefore = mocks.mounts.length;

    act(() => button?.click());

    expect(fakeBox()).not.toBeNull();
    expect(mocks.mounts.length).toBeGreaterThan(mountsBefore);
    expect(lastMount().options?.onSlow).toBeTypeOf("function");
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);
    expect(document.activeElement).toBe(button);
    expect(storedChoice()).toBeNull();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(fakeBox()?.closest("[inert]")).toBeNull();
    expect(shownLine()).toBe(constants.READY_3D_LINE);
  });

  it("falls back to the flat cover with a line and Try 3D when the renderer cannot lay the box out", () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    const button = switchButton();
    act(() => button?.focus());

    act(() => lastMount().options?.onFailure?.("scene-failed"));

    expect(fakeBox()).toBeNull();
    expect(flatImage()?.alt).toBe("CATAN box cover");
    expect(shownLine()).toBe(constants.DRAW_FAILED_LINE);
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(document.activeElement).toBe(button);
    expect(storedChoice()).toBeNull();
    expect(store.getSnapshot().webglFailed).toBe(false);

    act(() => button?.click());
    expect(fakeBox()).not.toBeNull();
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);
  });

  it("keeps a box the renderer cannot lay out flat when a new front comes, and logs it once", () => {
    render({ box: { ...BOX, front: { kind: "pending" } } });
    act(() =>
      lastMount().options?.onFailure?.("scene-failed", new RangeError("zero"))
    );
    const mountsBefore = mocks.mounts.length;

    render();

    expect(fakeBox()).toBeNull();
    expect(mocks.mounts.length).toBe(mountsBefore);
    expect(shownLine()).toBe(constants.DRAW_FAILED_LINE);
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(mocks.logError).toHaveBeenCalledOnce();
  });

  it("says 3D could not draw the box when the title card the wait ended in fails under the box mounted with the placeholder", () => {
    vi.useFakeTimers();
    render({ box: { ...BOX, front: { kind: "pending" } } });
    const mounted = lastMount().options;
    act(() => {
      vi.advanceTimersByTime(constants.COVER_WAIT_MS);
    });
    expect(flatImage()).toBeNull();
    expect(lastMount().options?.background).toBe(mounted?.background);

    // The renderer keeps the options it was mounted with.
    act(() => mounted?.onLoad?.({ failedArtwork: ["front"] }));

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.DRAW_FAILED_LINE);
  });

  it("says 3D could not load the cover when the cover a refresh brings fails under the box mounted with the title card", () => {
    render({ box: { ...BOX, front: { kind: "card" } } });
    const mounted = lastMount().options;

    render();
    expect(flatImage()?.alt).toBe("CATAN box cover");
    act(() => mounted?.onLoad?.({ failedArtwork: ["front"] }));

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.COVER_FAILED_LINE);
  });

  it("tries the cover a refresh brings in the 3D box after the title card could not be painted", () => {
    render({ box: { ...BOX, front: { kind: "card" } } });
    act(() =>
      lastMount().options?.onLoad?.({
        failedArtwork: ["front"],
        frontFailureCause: new TypeError("context.roundRect is not a function"),
      })
    );
    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.DRAW_FAILED_LINE);

    render();

    expect(fakeBox()).not.toBeNull();
    expect(lastMount().game.covers.front).toBe(
      "https://cdn.example.com/covers/13.webp"
    );
    expect(shownLine()).toBe("");
  });

  it("shows the box when only another face fails to load", () => {
    render();
    const flat = flatImage()?.parentElement;

    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["back"] }));

    expect(flat?.getAttribute("aria-hidden")).toBe("true");
    expect(fakeBox()?.closest("[inert]")).toBeNull();
  });

  it("waits for the new box's textures again after the visitor goes flat and back to 3D", () => {
    // A visitor's own choice of 3D runs no probe, so the box comes back under the same mount key.
    localStorage.setItem(
      constants.BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "3d", by: "visitor" })
    );
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    const button = switchButton();

    act(() => button?.click());
    act(() => button?.click());

    expect(fakeBox()).not.toBeNull();
    expect(flatImage()?.parentElement?.getAttribute("aria-hidden")).toBe(
      "false"
    );
    expect(fakeBox()?.closest("[inert]")).not.toBeNull();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(flatImage()?.parentElement?.getAttribute("aria-hidden")).toBe(
      "true"
    );
  });

  it("keeps the flat title card for assistive technology until the 3D card has drawn", () => {
    render({ box: { ...BOX, front: { kind: "card" } } });
    const flat = container.querySelector('[role="img"]')?.parentElement;
    expect(flat?.getAttribute("aria-hidden")).toBe("false");
    expect(fakeBox()?.closest("[inert]")).not.toBeNull();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(flat?.getAttribute("aria-hidden")).toBe("true");
    expect(fakeBox()?.closest("[inert]")).toBeNull();
  });

  it("switches to the flat cover and back with one button that keeps focus, and remembers the choice", () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    const button = switchButton();
    act(() => button?.focus());
    expect(button?.textContent).toBe(constants.SHOW_FLAT_LABEL);

    act(() => button?.click());

    expect(fakeBox()).toBeNull();
    expect(flatImage()?.alt).toBe("CATAN box cover");
    expect(switchButton()).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(button?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(storedChoice()).toEqual({ mode: "2d", by: "visitor" });

    act(() => button?.click());

    expect(fakeBox()).not.toBeNull();
    expect(document.activeElement).toBe(button);
    expect(button?.textContent).toBe(constants.CANCEL_3D_LABEL);
    expect(storedChoice()).toEqual({ mode: "3d", by: "visitor" });

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(document.activeElement).toBe(button);
    expect(button?.textContent).toBe(constants.SHOW_FLAT_LABEL);
  });

  it("offers to cancel 3D while the box loads after Try 3D, and to show the flat cover once it shows", () => {
    store = createStore({ webgl: true, weak: true });
    render();
    const button = switchButton();
    act(() => button?.click());

    expect(fakeBox()?.closest("[inert]")).not.toBeNull();
    expect(button?.textContent).toBe(constants.CANCEL_3D_LABEL);
    // `SwitchSizers` holds the room of every label, this one included, from the stylesheet.
    const sizers = [
      ...(button?.parentElement?.querySelectorAll(`.${styles.switchSizer}`) ??
        []),
    ];
    expect(sizers).toHaveLength(constants.SWITCH_LABELS.length);
    expect(constants.SWITCH_LABELS).toContain(constants.CANCEL_3D_LABEL);

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(switchButton()).toBe(button);
    expect(button?.textContent).toBe(constants.SHOW_FLAT_LABEL);
  });

  it("opens flat on a later visit after the visitor chose the flat cover", () => {
    localStorage.setItem(
      constants.BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "2d", by: "visitor" })
    );

    render();

    expect(fakeBox()).toBeNull();
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(shownLine()).toBe("");
  });

  it("shows the flat cover and says why on a device the check finds weak, and stores the verdict", () => {
    store = createStore({ webgl: true, weak: true });

    render();

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.SLOW_DEVICE_LINE);
    expect(announcedLine()).toBe("");
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(storedChoice()).toEqual({ mode: "2d", by: "check" });
  });

  it("falls back to the flat cover when the frame-time probe finds the device slow, and stores it", () => {
    render();

    act(() => lastMount().options?.onSlow?.());

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.SLOW_DEVICE_LINE);
    expect(storedChoice()).toEqual({ mode: "2d", by: "check" });
  });

  it("falls back for this visit only, storing nothing, when the probe finds it slow on a sheet beside a drawing collection wall", () => {
    stubSheetScreen();
    const wallHost = document.createElement("div");
    wallHost.setAttribute("data-wall-drawing", "");
    document.body.append(wallHost);
    render();

    act(() => lastMount().options?.onSlow?.());
    wallHost.remove();

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.SLOW_DEVICE_LINE);
    expect(storedChoice()).toBeNull();
  });

  it("falls back for this visit only, storing nothing, when a wall that mounted after it has gone again", () => {
    stubSheetScreen();
    render();

    // The wall mounts beside the drawing box, as its mount notes, then goes.
    const wallHost = document.createElement("div");
    wallHost.setAttribute("data-wall-drawing", "");
    document.body.append(wallHost);
    noteRenderersOverlap();
    wallHost.remove();
    act(() => lastMount().options?.onSlow?.());

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.SLOW_DEVICE_LINE);
    expect(storedChoice()).toBeNull();
  });

  it("notes that it drew beside the collection wall when it mounts while the wall draws, for the wall's own verdict", () => {
    stubSheetScreen();
    const wallHost = document.createElement("div");
    wallHost.setAttribute("data-wall-drawing", "");
    document.body.append(wallHost);
    render();
    wallHost.remove();

    expect(
      isSharedSlowVerdict({
        isOtherDrawing: false,
        wasOtherDrawingAtStart: false,
      })
    ).toBe(true);
  });

  it("takes a scheme change's remount as a new start, beside a wall that drew by then", () => {
    stubSheetScreen();
    render();
    const wallHost = document.createElement("div");
    wallHost.setAttribute("data-wall-drawing", "");
    document.body.append(wallHost);

    document.documentElement.style.setProperty("--ds-box-scene", "#1d1a22");
    act(() => {
      scheme.dispatchEvent(new Event("change"));
    });
    wallHost.remove();
    act(() => lastMount().options?.onSlow?.());

    expect(fakeBox()).toBeNull();
    expect(storedChoice()).toBeNull();
  });

  it("falls back for this visit only, storing nothing, when the wall it started beside has gone since", () => {
    stubSheetScreen();
    const wallHost = document.createElement("div");
    wallHost.setAttribute("data-wall-drawing", "");
    document.body.append(wallHost);
    render();

    wallHost.remove();
    act(() => lastMount().options?.onSlow?.());

    expect(fakeBox()).toBeNull();
    expect(storedChoice()).toBeNull();
  });

  it("falls back and stores the verdict when the probe finds it slow on a sheet with no collection wall drawing", () => {
    stubSheetScreen();
    render();
    expect(container.querySelector("[data-box-drawing]")).not.toBeNull();

    act(() => lastMount().options?.onSlow?.());

    expect(fakeBox()).toBeNull();
    expect(container.querySelector("[data-box-drawing]")).toBeNull();
    expect(storedChoice()).toEqual({ mode: "2d", by: "check" });
  });

  it("lets the visitor try 3D over the check's verdict, and never runs the probe for them", () => {
    localStorage.setItem(
      constants.BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "2d", by: "check" })
    );
    render();
    expect(shownLine()).toBe(constants.SLOW_DEVICE_LINE);

    act(() => switchButton()?.click());

    expect(fakeBox()).not.toBeNull();
    expect(lastMount().options?.onSlow).toBeUndefined();
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);
    expect(storedChoice()).toEqual({ mode: "3d", by: "visitor" });

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(shownLine()).toBe(constants.READY_3D_LINE);
  });

  it("shows the flat cover with no switch where the browser has no WebGL, even after the visitor chose 3D", () => {
    localStorage.setItem(
      constants.BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "3d", by: "visitor" })
    );
    store = createStore({ webgl: false });

    render();

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.NO_WEBGL_LINE);
    expect(switchButton()?.hidden).toBe(true);
  });

  it("falls back to the flat cover with a line and Try 3D when the renderer cannot start WebGL, and tries again when pressed", () => {
    render();

    act(() => lastMount().options?.onFailure?.("no-webgl"));

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.CONTEXT_LOST_LINE);
    expect(switchButton()?.hidden).toBe(false);
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(storedChoice()).toBeNull();

    act(() => switchButton()?.click());

    expect(fakeBox()).not.toBeNull();
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);
  });

  it("keeps focus on the switch when Try 3D finds the renderer cannot start WebGL", () => {
    localStorage.setItem(
      constants.BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "2d", by: "visitor" })
    );
    render();
    const button = switchButton();
    act(() => button?.focus());
    act(() => button?.click());
    expect(fakeBox()).not.toBeNull();

    act(() => lastMount().options?.onFailure?.("no-webgl"));

    expect(switchButton()?.hidden).toBe(false);
    expect(document.activeElement).toBe(button);
    expect(shownLine()).toBe(constants.CONTEXT_LOST_LINE);
  });

  it("keeps focus on the switch when a failure leaves it shown", () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    const button = switchButton();
    act(() => button?.focus());

    act(() => lastMount().options?.onFailure?.("context-lost"));

    expect(switchButton()?.hidden).toBe(false);
    expect(document.activeElement).toBe(button);
  });

  it("shows the flat cover for the rest of the visit after a lost context, without storing it", () => {
    render();

    act(() => lastMount().options?.onFailure?.("context-lost"));

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.CONTEXT_LOST_LINE);
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(storedChoice()).toBeNull();

    act(() => root.unmount());
    root = createRoot(container);
    render();

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.CONTEXT_LOST_LINE);
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
  });

  it("moves focus to the switch when the focused box loses its context", () => {
    render();
    const canvas = fakeBox();
    if (!(canvas instanceof HTMLElement)) {
      throw new Error("No 3D box to focus");
    }
    canvas.tabIndex = 0;
    act(() => canvas.focus());

    act(() => lastMount().options?.onFailure?.("context-lost"));

    expect(document.activeElement).toBe(switchButton());
  });

  it("moves focus to the switch when another tab chooses the flat cover while the 3D box has it", () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    act(() => boxCanvas().focus());

    act(() => chooseFlatInAnotherTab());

    expect(fakeBox()).toBeNull();
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(document.activeElement).toBe(switchButton());
  });

  it("leaves focus where it is when another tab chooses the flat cover while the 3D box does not have it", () => {
    const field = document.createElement("input");
    document.body.append(field);
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    act(() => field.focus());

    act(() => chooseFlatInAnotherTab());

    expect(fakeBox()).toBeNull();
    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it("announces why 3D went when a fallback moves focus from the box to the switch", () => {
    render();
    const canvas = fakeBox();
    if (!(canvas instanceof HTMLElement)) {
      throw new Error("No 3D box to focus");
    }
    canvas.tabIndex = 0;
    act(() => canvas.focus());
    expect(announcedLine()).toBe("");

    act(() => lastMount().options?.onFailure?.("context-lost"));

    expect(document.activeElement).toBe(switchButton());
    expect(announcedLine()).toBe(constants.CONTEXT_LOST_LINE);
  });

  it("treats blocked storage as no choice, and the switch still works for the visit", () => {
    store = new BoxViewStore({
      storage: () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
      inspectDevice: () => STRONG,
    });
    render();
    expect(fakeBox()).not.toBeNull();

    act(() => switchButton()?.click());

    expect(fakeBox()).toBeNull();
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
  });

  it("draws the title card in the game's first shelf's colours", () => {
    render({ box: { ...BOX, front: { kind: "card" } }, cardShelf: "wishlist" });

    expect(lastMount().game.covers.front).toEqual({
      name: "CATAN",
      year: 1995,
      background: "#ffd36b",
      ink: "#2a2633",
    });
    const card = container.querySelector("span")?.parentElement;
    expect(card?.style.background).toBe("var(--ds-shelf-wishlist)");
    expect(card?.style.color).toBe("var(--ds-on-shelf-wishlist)");
  });

  it("draws the title card in coral on the game's own page", () => {
    render({ box: { ...BOX, front: { kind: "card" } }, cardShelf: null });

    expect(lastMount().game.covers.front).toEqual({
      name: "CATAN",
      year: 1995,
      background: "#c4473d",
      ink: "#ffffff",
    });
  });

  it("shows the placeholder while the cover is processed, then the title card after 2 minutes", () => {
    vi.useFakeTimers();
    render({ box: { ...BOX, front: { kind: "pending" } } });
    expect(flatImage()?.alt).toBe("CATAN, cover not ready yet");
    expect(lastMount().game.covers.front).toBe("/placeholder-cover.png");

    act(() => {
      vi.advanceTimersByTime(constants.COVER_WAIT_MS);
    });

    expect(mocks.refresh).toHaveBeenCalledTimes(
      constants.COVER_WAIT_MS / constants.COVER_POLL_INTERVAL_MS - 1
    );
    expect(flatImage()).toBeNull();
    expect(lastMount().game.covers.front).toMatchObject({ name: "CATAN" });
  });

  it("shows the title card with no wait once a refresh finds the processor gave the cover up", () => {
    render({ box: { ...BOX, front: { kind: "pending" } } });

    render({ box: { ...BOX, front: { kind: "card" } } });

    expect(flatImage()).toBeNull();
    expect(lastMount().game.covers.front).toMatchObject({ name: "CATAN" });
  });

  it("loads the flat cover first, in the stored size nearest its drawn width, and the 3D box in full", () => {
    const srcSet =
      "https://cdn.example.com/covers/13.medium.webp 640w, https://cdn.example.com/covers/13.webp 1024w";
    render({
      box: {
        ...BOX,
        front: {
          kind: "cover",
          url: "https://cdn.example.com/covers/13.webp",
          aspect: 1,
          srcSet,
        },
        frontAspect: 1,
      },
    });

    expect(flatImage()?.getAttribute("srcset")).toBe(srcSet);
    expect(flatImage()?.getAttribute("sizes")).toBe(
      "(max-width: 820px) calc((100vw - 32px) * 0.6), max(267px, 55svh * 0.6)"
    );
    expect(flatImage()?.getAttribute("fetchpriority")).toBe("high");
    expect(lastMount().game.covers.front).toBe(
      "https://cdn.example.com/covers/13.webp"
    );
  });

  it("swaps the placeholder for the cover when a refresh brings it", () => {
    render({ box: { ...BOX, front: { kind: "pending" } } });

    render();

    expect(flatImage()?.alt).toBe("CATAN box cover");
    expect(lastMount().game.covers.front).toBe(
      "https://cdn.example.com/covers/13.webp"
    );
  });

  it("shows the flat front again until the cover a refresh brings has loaded in the 3D box", () => {
    render({ box: { ...BOX, front: { kind: "pending" } } });
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(flatImage()?.parentElement?.getAttribute("aria-hidden")).toBe(
      "true"
    );

    render();

    expect(flatImage()?.alt).toBe("CATAN box cover");
    expect(flatImage()?.parentElement?.getAttribute("aria-hidden")).toBe(
      "false"
    );
    expect(fakeBox()?.closest("[inert]")).not.toBeNull();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(flatImage()?.parentElement?.getAttribute("aria-hidden")).toBe(
      "true"
    );
    expect(fakeBox()?.closest("[inert]")).toBeNull();
  });

  it("keeps a pouch's 3D box shown when a refresh brings the cover, since the pouch draws its cutout as the front", () => {
    const pouch: GameBoxView = {
      ...BOX,
      shape: {
        kind: "pouch",
        cutout: "https://cdn.example.com/cut.webp",
        outline: {
          aspect: 1.8,
          points: [
            [0.1, 0],
            [0.9, 0],
            [1, 1],
          ],
        },
      },
      frontAspect: 1.8,
    };
    render({ box: { ...pouch, front: { kind: "pending" } } });
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    render({ box: pouch });

    expect(flatImage()?.alt).toBe("CATAN box cover");
    expect(flatImage()?.parentElement?.getAttribute("aria-hidden")).toBe(
      "true"
    );
    expect(fakeBox()?.closest("[inert]")).toBeNull();
  });

  it("keeps the flat front, and says why, when the cover a refresh brings fails to load in the 3D box", () => {
    render({ box: { ...BOX, front: { kind: "pending" } } });
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["front"] }));

    expect(flatImage()?.parentElement?.getAttribute("aria-hidden")).toBe(
      "false"
    );
    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.COVER_FAILED_LINE);
  });

  it("tries the cover a refresh brings in the 3D box after the placeholder failed to load there", () => {
    render({ box: { ...BOX, front: { kind: "pending" } } });
    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["front"] }));
    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.COVER_FAILED_LINE);

    render();

    expect(fakeBox()).not.toBeNull();
    expect(lastMount().game.covers.front).toBe(
      "https://cdn.example.com/covers/13.webp"
    );
    expect(shownLine()).toBe("");
  });

  it("gives focus back to the box once the cover a refresh brings shows, when hiding it dropped focus", () => {
    render({ box: { ...BOX, front: { kind: "pending" } } });
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    act(() => boxCanvas().focus());

    render();
    // jsdom keeps focus inside an inert element; a browser drops it to the page, as this does.
    act(() => boxCanvas().blur());
    expect(document.activeElement).toBe(document.body);

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(document.activeElement).toBe(boxCanvas());
  });

  it("moves focus to the switch when the cover a refresh brings fails while the hidden box had it", () => {
    render({ box: { ...BOX, front: { kind: "pending" } } });
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    act(() => boxCanvas().focus());

    render();
    act(() => boxCanvas().blur());
    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["front"] }));

    expect(document.activeElement).toBe(switchButton());
  });

  it("leaves focus on the page when the box shows after the visitor moved focus off it", () => {
    render({ box: { ...BOX, front: { kind: "pending" } } });
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    act(() => boxCanvas().focus());
    act(() => boxCanvas().blur());

    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(document.activeElement).toBe(document.body);
  });

  it("says under the box when its size is estimated", () => {
    render({ box: { ...BOX, sizeEstimated: true } });

    expect(container.textContent).toContain(
      "Box size estimated: BGG lists no dimensions for this game."
    );
  });

  it("gives the estimate note its own line, outside the switch's row, so the switch never rewraps it", () => {
    const html = renderToString(
      viewer({ box: { ...BOX, sizeEstimated: true } })
    );
    const server = document.createElement("div");
    server.innerHTML = html;
    render({ box: { ...BOX, sizeEstimated: true } });

    for (const rendered of [server, container]) {
      // The switch sits in its own room inside the row.
      const row =
        rendered.querySelector("button")?.parentElement?.parentElement;
      const note = [...rendered.querySelectorAll("p")].find(
        (paragraph) => paragraph.textContent === constants.ESTIMATED_SIZE_NOTE
      );
      expect(note).toBeDefined();
      expect(row?.contains(note ?? null)).toBe(false);
      // The note sits in its own room, under the row.
      expect(note?.parentElement).toBe(row?.nextElementSibling);
    }
  });

  it("says nothing about the size when BGG measured it, holding the note's room with its words drawn by the stylesheet", () => {
    render();

    expect(container.textContent).not.toContain("Box size estimated");
    const sizer = container.querySelector(`.${styles.noteSizer}`);
    expect(sizer?.getAttribute("aria-hidden")).toBe("true");
    const drawn = drawnTextsOf({
      cssPath: join(import.meta.dirname, "GameBoxViewer.module.css"),
      styles,
    });
    expect(drawn.get(styles.noteSizer)).toBe(constants.ESTIMATED_SIZE_NOTE);
  });

  it("stays flat for a box nothing has sized yet, holding no row for a switch it never shows", () => {
    const importGameBox = vi.fn(() => Promise.resolve(FakeGameBox));
    loader = new GameBoxLoader({ importGameBox });
    const unsized = { box: { ...BOX, size: null } };
    const server = document.createElement("div");
    server.innerHTML = renderToString(viewer(unsized));
    render(unsized);

    expect(importGameBox).not.toHaveBeenCalled();
    expect(fakeBox()).toBeNull();
    expect(flatImage()?.alt).toBe("CATAN box cover");
    for (const rendered of [server, container]) {
      // The viewer holds the stage and the note's room: no switch's row between them, and no room
      // for a line, only the line's quiet place and its live region.
      const lineRoom = rendered.querySelector('[role="status"]')?.parentElement;
      expect(rendered.querySelector("button")).toBeNull();
      expect(lineRoom?.childElementCount).toBe(2);
      expect(lineRoom?.parentElement?.parentElement?.childElementCount).toBe(2);
    }
  });

  it("runs no device check for a box nothing has sized, which can only be flat", () => {
    const inspectDevice = vi.fn(() => STRONG);
    store = new BoxViewStore({ storage: () => localStorage, inspectDevice });

    render({ box: { ...BOX, size: null } });
    expect(inspectDevice).not.toHaveBeenCalled();

    render();
    expect(inspectDevice).toHaveBeenCalledOnce();
  });
});

describe("GameBoxViewer's turn buttons", () => {
  function turnGroup(): HTMLElement | null {
    return container.querySelector("fieldset");
  }

  function turnButton(label: string): HTMLButtonElement {
    const button = turnGroup()?.querySelector(`button[aria-label="${label}"]`);
    if (!(button instanceof HTMLButtonElement)) {
      throw new Error(`No turn button named ${label}`);
    }
    return button;
  }

  function showBox(): void {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
  }

  it("shows a named group of buttons beside the switch once the 3D box shows, and not while it loads", () => {
    const server = document.createElement("div");
    server.innerHTML = renderToString(viewer());
    expect(server.querySelector("fieldset")).toBeNull();

    render();
    expect(fakeBox()).not.toBeNull();
    expect(turnGroup()).toBeNull();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    const group = turnGroup();
    expect(group?.getAttribute("aria-label")).toBe(
      constants.TURN_BUTTONS_LABEL
    );
    const buttons = [...(group?.querySelectorAll("button") ?? [])];
    expect(buttons.map((button) => button.getAttribute("aria-label"))).toEqual([
      "Zoom in",
      "Zoom out",
      "Reset view",
    ]);
    for (const button of buttons) {
      expect(button.type).toBe("button");
      // An SVG drawn in the text colour, since a text glyph may fall back to a colour emoji.
      const glyph = button.querySelector("svg");
      expect(glyph?.getAttribute("aria-hidden")).toBe("true");
      expect(glyph?.getAttribute("stroke")).toBe("currentColor");
      expect(button.textContent).toBe("");
    }
    expect(group?.parentElement?.parentElement).toBe(
      switchButton()?.parentElement?.parentElement
    );
  });

  it("holds an unseen square for each button, hidden from assistive technology, from the server render on, with the buttons laid over them", () => {
    const server = document.createElement("div");
    server.innerHTML = renderToString(viewer());
    render();

    for (const rendered of [server, container]) {
      // The switch's row holds the switch's room, then the turn buttons'.
      const room =
        rendered.querySelector("button")?.parentElement?.nextElementSibling;
      const sizers = room?.firstElementChild;
      expect(sizers?.getAttribute("aria-hidden")).toBe("true");
      expect(sizers?.children.length).toBe(constants.TURN_BUTTONS.length);
      expect(constants.TURN_BUTTONS.length).toBe(3);
      expect(sizers?.textContent).toBe("");
    }

    showBox();
    const group = turnGroup();
    expect(group?.previousElementSibling?.getAttribute("aria-hidden")).toBe(
      "true"
    );
    expect(group?.previousElementSibling?.children.length).toBe(3);
  });

  it("steps the 3D box as each button's key does, keeping focus on the button and the box mounted", () => {
    showBox();
    const mountsBefore = mocks.mounts.length;

    for (const { label, action } of constants.TURN_BUTTONS) {
      const button = turnButton(label);
      act(() => button.focus());
      act(() => button.click());
      expect(mocks.step).toHaveBeenLastCalledWith(action);
      expect(document.activeElement).toBe(button);
    }

    expect(mocks.step.mock.calls.map(([action]) => action)).toEqual([
      "zoom-in",
      "zoom-out",
      "reset",
    ]);
    expect(fakeBox()?.closest("[inert]")).toBeNull();
    expect(mocks.mounts.length).toBe(mountsBefore);
    expect(storedChoice()).toBeNull();
  });

  it("starts the 3D box's swing over from the front once a travelling copy has gone, as it shows in one step", async () => {
    showBox();
    const root = document.documentElement;

    await act(async () => {
      root.setAttribute("data-box-copy-gone", "");
      await Promise.resolve();
    });
    expect(mocks.restartSwing).toHaveBeenCalledOnce();

    await act(async () => {
      root.removeAttribute("data-box-copy-gone");
      await Promise.resolve();
    });
    expect(mocks.restartSwing).toHaveBeenCalledOnce();
  });

  it("takes the buttons away with the 3D box when the visitor goes flat", () => {
    showBox();
    expect(turnGroup()).not.toBeNull();

    act(() => switchButton()?.click());

    expect(fakeBox()).toBeNull();
    expect(turnGroup()).toBeNull();
  });

  it("takes the buttons away while a new front hides the box, and brings them back once it shows", () => {
    showBox();

    render({
      box: {
        ...BOX,
        front: {
          kind: "cover",
          url: "https://cdn.example.com/covers/13-new.webp",
          aspect: 1024 / 768,
          srcSet: undefined,
        },
      },
    });
    expect(turnGroup()).toBeNull();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(turnGroup()).not.toBeNull();
  });

  it("gives a turn button its focus back once a scheme change's remounted box shows, unless the visitor pressed the switch", () => {
    showBox();
    act(() => turnButton("Zoom in").focus());

    document.documentElement.style.setProperty("--ds-box-scene", "#1d1a22");
    act(() => {
      scheme.dispatchEvent(new Event("change"));
    });
    expect(turnGroup()).toBeNull();
    expect(document.activeElement).toBe(switchButton());

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(document.activeElement).toBe(turnButton("Zoom in"));

    document.documentElement.style.setProperty("--ds-box-scene", "#fff1ec");
    act(() => {
      scheme.dispatchEvent(new Event("change"));
    });
    act(() => switchButton()?.click());
    act(() => switchButton()?.click());
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(document.activeElement).toBe(switchButton());
  });

  it("moves focus to the switch when the buttons go while one has focus", () => {
    showBox();
    const button = turnButton("Zoom in");
    act(() => button.focus());

    act(() => lastMount().options?.onFailure?.("context-lost"));

    expect(turnGroup()).toBeNull();
    expect(document.activeElement).toBe(switchButton());
  });
});

describe("GameBoxViewer's 3D box in the page", () => {
  it("keeps Space on the focused box from scrolling the page, and leaves its other keys alone", () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    function press(key: string): boolean {
      const event = new KeyboardEvent("keydown", {
        key,
        bubbles: true,
        cancelable: true,
      });
      boxCanvas().dispatchEvent(event);
      return event.defaultPrevented;
    }

    expect(press(" ")).toBe(true);
    expect(press("Tab")).toBe(false);
  });

  it("shows a hand over the box, which can be dragged round", () => {
    const viewerStyles = addViewerStyles();
    try {
      render();
      const box = fakeBox();
      expect(box === null ? null : getComputedStyle(box).cursor).toBe("grab");
    } finally {
      viewerStyles.remove();
    }
  });

  it("stays flat under forced colours with no switch and no line, checks nothing and stores nothing, and shows 3D once they go", () => {
    const forced = Object.assign(new EventTarget(), { matches: true });
    vi.stubGlobal("matchMedia", (media: string) =>
      media === FORCED_COLORS_QUERY ? forced : scheme
    );
    const inspectDevice = vi.fn(() => STRONG);
    store = new BoxViewStore({ storage: () => localStorage, inspectDevice });

    render();

    expect(fakeBox()).toBeNull();
    expect(flatImage()?.alt).toBe("CATAN box cover");
    expect(switchButton()?.hidden).toBe(true);
    expect(shownLine()).toBe("");
    expect(inspectDevice).not.toHaveBeenCalled();
    expect(storedChoice()).toBeNull();

    forced.matches = false;
    act(() => {
      forced.dispatchEvent(new Event("change"));
    });
    expect(fakeBox()).not.toBeNull();
  });

  describe("as forced colours turn on", () => {
    /**
     * Shows the 3D box inside `parent`, focuses what `find` finds, and turns forced colours on.
     * `onFocused` runs before they do, `onForced` before the page hears of them.
     */
    function forceColors({
      parent,
      find,
      onFocused,
      onForced,
    }: {
      parent: HTMLElement;
      find: () => HTMLElement | null;
      onFocused?: () => void;
      onForced?: () => void;
    }) {
      const forced = Object.assign(new EventTarget(), { matches: false });
      vi.stubGlobal("matchMedia", (media: string) =>
        media === FORCED_COLORS_QUERY ? forced : scheme
      );
      document.body.append(parent);
      parent.append(container);
      onTestFinished(() => {
        document.body.append(container);
        parent.remove();
      });
      render();
      act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
      const target = find();
      act(() => target?.focus());
      expect(document.activeElement).toBe(target);

      onFocused?.();
      forced.matches = true;
      onForced?.();
      act(() => {
        forced.dispatchEvent(new Event("change"));
      });
      expect(fakeBox()).toBeNull();
    }

    const targets: [string, () => HTMLElement | null][] = [
      ["the box", boxCanvas],
      ["its switch", switchButton],
      [
        "a turn button",
        () => container.querySelector<HTMLElement>("fieldset button"),
      ],
    ];

    it.each(targets)(
      "moves focus from %s to the title of the game in the pane",
      (_name, find) => {
        const pane = document.createElement("div");
        pane.setAttribute("data-game-pane", "");
        const title = document.createElement("h1");
        title.tabIndex = -1;
        pane.append(title);

        forceColors({ parent: pane, find });

        expect(document.activeElement).toBe(title);
      }
    );

    it("moves focus from a button the stylesheet hid, and the browser took focus off, before the page heard of the colours", () => {
      const main = document.createElement("main");
      main.id = "main-content";
      main.tabIndex = -1;

      forceColors({
        parent: main,
        find: switchButton,
        onForced: () => act(() => switchButton()?.blur()),
      });

      expect(document.activeElement).toBe(main);
    });

    it("leaves focus alone when the visitor moved it off the box before", () => {
      const main = document.createElement("main");
      main.id = "main-content";
      main.tabIndex = -1;

      forceColors({
        parent: main,
        find: switchButton,
        onFocused: () => act(() => switchButton()?.blur()),
      });

      expect(document.activeElement).toBe(document.body);
    });

    it("moves focus to the page's content on the game's own page, whose title takes none", () => {
      const main = document.createElement("main");
      main.id = "main-content";
      main.tabIndex = -1;

      forceColors({ parent: main, find: switchButton });

      expect(document.activeElement).toBe(main);
    });
  });

  it("mounts the 3D box only once the sheet around it has slid in", async () => {
    let endSlide: () => void = () => undefined;
    const slide = {
      playState: "running",
      finished: new Promise<void>((resolve) => {
        endSlide = resolve;
      }),
    };
    container.setAttribute("data-game-pane", "");
    container.style.setProperty("--ds-duration-sheet", "320ms");
    container.style.setProperty("--sheet-shown", "60dvh");
    Object.defineProperty(container, "animate", { value: () => slide });
    slideSheetIn(container);
    render();
    expect(fakeBox()).toBeNull();

    slide.playState = "finished";
    await act(async () => {
      endSlide();
      await slide.finished;
    });

    expect(fakeBox()).not.toBeNull();
  });

  it("mounts the 3D box only once the copy travelling to its stage has gone", async () => {
    const page = document.documentElement;
    page.setAttribute("data-box-copy-shown", "");
    render();
    expect(fakeBox()).toBeNull();
    expect(switchButton()?.hidden).toBe(true);

    await act(async () => {
      page.removeAttribute("data-box-copy-shown");
      await Promise.resolve();
    });

    expect(fakeBox()).not.toBeNull();
  });
});

describe("GameBoxViewer loading the 3D box", () => {
  function failingThenWorkingLoader() {
    const importGameBox = vi
      .fn<() => Promise<typeof FakeGameBox>>()
      .mockRejectedValueOnce(new Error("Failed to load chunk"))
      .mockResolvedValue(FakeGameBox);
    loader = new GameBoxLoader({ importGameBox });
    return importGameBox;
  }

  it("loads the box's code only once the check chose 3D, and shows it", async () => {
    const importGameBox = vi.fn(() => Promise.resolve(FakeGameBox));
    loader = new GameBoxLoader({ importGameBox });
    store = createStore({ webgl: true, weak: true });

    render();
    await settle();
    expect(importGameBox).not.toHaveBeenCalled();

    act(() => switchButton()?.click());
    await settle();

    expect(importGameBox).toHaveBeenCalledOnce();
    expect(fakeBox()).not.toBeNull();
  });

  it("keeps the flat cover with a line and Try 3D when the box's code fails to load, instead of breaking the page", async () => {
    failingThenWorkingLoader();
    render();
    await settle();

    expect(fakeBox()).toBeNull();
    expect(flatImage()?.alt).toBe("CATAN box cover");
    expect(shownLine()).toBe(constants.LOAD_FAILED_LINE);
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(switchButton()?.hidden).toBe(false);
  });

  it("fetches the code again when the visitor presses Try 3D, keeping focus on the switch", async () => {
    const importGameBox = failingThenWorkingLoader();
    render();
    await settle();
    const button = switchButton();
    act(() => button?.focus());

    act(() => button?.click());
    await settle();

    expect(importGameBox).toHaveBeenCalledTimes(2);
    expect(fakeBox()).not.toBeNull();
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);
    expect(button?.textContent).toBe(constants.CANCEL_3D_LABEL);
    expect(document.activeElement).toBe(button);
  });

  // A loader whose import waits until the test settles it. The executor runs at once, so both
  // are set by the time they are returned.
  function pendingLoader() {
    let resolve: (GameBox: typeof FakeGameBox) => void = () => undefined;
    let reject: (reason: Error) => void = () => undefined;
    const promise = new Promise<typeof FakeGameBox>(
      (resolvePromise, rejectPromise) => {
        resolve = resolvePromise;
        reject = rejectPromise;
      }
    );
    loader = new GameBoxLoader({ importGameBox: () => promise });
    return { resolve, reject };
  }

  it("goes flat when the visitor presses Cancel 3D before the code arrives, keeping focus on the switch", () => {
    pendingLoader();
    store = createStore({ webgl: true, weak: true });
    render();
    const button = switchButton();
    act(() => button?.focus());
    act(() => button?.click());
    expect(button?.textContent).toBe(constants.CANCEL_3D_LABEL);

    act(() => button?.click());

    expect(fakeBox()).toBeNull();
    expect(flatImage()?.alt).toBe("CATAN box cover");
    expect(switchButton()).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(button?.textContent).toBe(constants.TRY_3D_LABEL);
    expect(storedChoice()).toEqual({ mode: "2d", by: "visitor" });
  });

  it("says 3D is loading after the visitor presses Try 3D, keeps the switch focusable, and says it is ready once the box shows", async () => {
    const pending = pendingLoader();
    store = createStore({ webgl: true, weak: true });
    render();
    const button = switchButton();
    act(() => button?.focus());
    expect(shownLine()).toBe(constants.SLOW_DEVICE_LINE);

    act(() => button?.click());

    expect(shownLine()).toBe(constants.LOADING_3D_LINE);
    expect(document.activeElement).toBe(button);
    expect(button?.disabled).toBe(false);
    expect(button?.hasAttribute("aria-disabled")).toBe(false);

    pending.resolve(FakeGameBox);
    await settle();
    // The code is in, but the box still waits for its textures behind the flat cover.
    expect(fakeBox()?.closest("[inert]")).not.toBeNull();
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(shownLine()).toBe(constants.READY_3D_LINE);
    expect(document.activeElement).toBe(button);
  });

  it("hides the line at once, without fading, in the render that says the box is ready, and keeps it announced", () => {
    const viewerStyles = addViewerStyles();
    try {
      store = createStore({ webgl: true, weak: true });
      render();
      act(() => switchButton()?.click());
      const line = container.querySelector('[role="status"]');
      if (line === null) {
        throw new Error("No status line");
      }
      expect(shownLine()).toBe(constants.LOADING_3D_LINE);
      expect(getComputedStyle(line).opacity).toBe("1");

      act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

      expect(shownLine()).toBe(constants.READY_3D_LINE);
      expect(container.querySelector('[role="status"]')).toBe(line);
      expect(line.closest("[aria-hidden]")).toBeNull();
      expect(getComputedStyle(line).opacity).toBe("0");
      expect(getComputedStyle(line).transition).toBe("none");
    } finally {
      viewerStyles.remove();
    }
  });

  it("clears the ready line when the visitor presses the switch again", () => {
    store = createStore({ webgl: true, weak: true });
    render();
    const button = switchButton();
    act(() => button?.click());
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(shownLine()).toBe(constants.READY_3D_LINE);

    act(() => button?.click());

    expect(shownLine()).toBe("");
    expect(button?.textContent).toBe(constants.TRY_3D_LABEL);
  });

  it("drops the ready line on a fallback, so 3D coming back by itself says nothing", () => {
    store = createStore({ webgl: true, weak: true });
    render();
    act(() => switchButton()?.click());
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(shownLine()).toBe(constants.READY_3D_LINE);

    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["front"] }));
    expect(shownLine()).toBe(constants.COVER_FAILED_LINE);
    // A new front clears this box's failure, so 3D returns without the visitor asking.
    render({ box: { ...BOX, front: { kind: "pending" } } });
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(fakeBox()?.closest("[inert]")).toBeNull();
    expect(shownLine()).toBe("");
  });

  it("drops the ready line when a scheme change hides the box again, and says nothing once it shows", () => {
    store = createStore({ webgl: true, weak: true });
    render();
    act(() => switchButton()?.click());
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(shownLine()).toBe(constants.READY_3D_LINE);

    document.documentElement.style.setProperty("--ds-box-scene", "#1d1a22");
    act(() => {
      scheme.dispatchEvent(new Event("change"));
    });

    expect(lastMount().options?.background).toBe("#1d1a22");
    expect(fakeBox()?.closest("[inert]")).not.toBeNull();
    expect(shownLine()).toBe("");

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(fakeBox()?.closest("[inert]")).toBeNull();
    expect(shownLine()).toBe("");
  });

  it("drops the ready line when a new front hides the box again, and says nothing once it shows", () => {
    store = createStore({ webgl: true, weak: true });
    render({ box: { ...BOX, front: { kind: "pending" } } });
    act(() => switchButton()?.click());
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    expect(shownLine()).toBe(constants.READY_3D_LINE);

    render();

    expect(fakeBox()?.closest("[inert]")).not.toBeNull();
    expect(shownLine()).toBe("");

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(fakeBox()?.closest("[inert]")).toBeNull();
    expect(shownLine()).toBe("");
  });

  it("says nothing while 3D the check chose loads within a second, nor once it shows", async () => {
    vi.useFakeTimers();
    const pending = pendingLoader();
    render();
    await settle();

    expect(loader.getSnapshot().kind).toBe("loading");
    expect(shownLine()).toBe("");

    act(() => vi.advanceTimersByTime(constants.LOADING_LINE_DELAY_MS - 1));
    pending.resolve(FakeGameBox);
    await settle();
    expect(fakeBox()).not.toBeNull();
    expect(shownLine()).toBe("");

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    act(() => vi.advanceTimersByTime(constants.LOADING_LINE_DELAY_MS * 10));
    expect(fakeBox()?.closest("[inert]")).toBeNull();
    expect(shownLine()).toBe("");
  });

  it("says 3D is loading beside Cancel 3D once 3D the check chose has taken over a second, then that it is ready, announcing neither, since nobody asked", async () => {
    vi.useFakeTimers();
    const pending = pendingLoader();
    render();
    await settle();
    const line = container.querySelector('[role="status"]');
    if (line === null) {
      throw new Error("No status line");
    }
    const said: string[] = [];
    const observer = new MutationObserver(() => {
      said.push(line.textContent ?? "");
    });
    observer.observe(line, {
      childList: true,
      characterData: true,
      subtree: true,
    });

    act(() => vi.advanceTimersByTime(constants.LOADING_LINE_DELAY_MS - 1));
    expect(shownLine()).toBe("");
    expect(switchButton()?.hidden).toBe(true);

    act(() => vi.advanceTimersByTime(1));
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);
    expect(switchButton()?.textContent).toBe(constants.CANCEL_3D_LABEL);

    pending.resolve(FakeGameBox);
    await settle();
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    render();
    await settle();
    observer.disconnect();

    expect(shownLine()).toBe(constants.READY_3D_LINE);
    expect(switchButton()?.textContent).toBe(constants.SHOW_FLAT_LABEL);
    expect(said).toEqual([]);
  });

  it("drops the loading line when the visitor goes back to flat before 3D shows", () => {
    pendingLoader();
    store = createStore({ webgl: true, weak: true });
    render();
    const button = switchButton();

    act(() => button?.click());
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);
    act(() => button?.click());

    expect(shownLine()).toBe("");
    expect(button?.textContent).toBe(constants.TRY_3D_LABEL);
  });

  it("replaces the loading line with the failure when the code does not load", async () => {
    const pending = pendingLoader();
    store = createStore({ webgl: true, weak: true });
    render();

    act(() => switchButton()?.click());
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);
    pending.reject(new Error("Failed to load chunk"));
    await settle();

    expect(shownLine()).toBe(constants.LOAD_FAILED_LINE);
    expect(switchButton()?.textContent).toBe(constants.TRY_3D_LABEL);
  });
});

describe("GameBoxViewer's flat front when its image fails", () => {
  function titleCard(within: Element = container): Element | null {
    return within.querySelector('[role="img"][aria-label="CATAN box cover"]');
  }

  it("shows the title card in place of a cover that fails to load", () => {
    store = createStore({ webgl: true, weak: true });
    render();
    const image = flatImage();
    expect(titleCard()).toBeNull();

    act(() => {
      image?.dispatchEvent(new Event("error"));
    });

    expect(flatImage()).toBeNull();
    expect(titleCard()?.textContent).toBe("CATAN1995");
  });

  it("shows the title card for a cover that failed before the page hydrated", () => {
    store = createStore({ webgl: true, weak: true });
    const server = document.createElement("div");
    server.innerHTML = renderToString(viewer());
    document.body.append(server);
    const image = server.querySelector("img");
    if (image === null) {
      throw new Error("The server rendered no image");
    }
    // A broken image is complete with no size, as the browser reports one it gave up on.
    Object.defineProperty(image, "complete", { value: true });

    let hydrated: Root | undefined;
    act(() => {
      hydrated = hydrateRoot(server, viewer());
    });

    expect(server.querySelector("img")).toBeNull();
    expect(titleCard(server)).not.toBeNull();
    act(() => hydrated?.unmount());
    server.remove();
  });

  it("keeps the cover while it is still loading after hydration", () => {
    store = createStore({ webgl: true, weak: true });
    const server = document.createElement("div");
    server.innerHTML = renderToString(viewer());
    document.body.append(server);

    let hydrated: Root | undefined;
    act(() => {
      hydrated = hydrateRoot(server, viewer());
    });

    expect(server.querySelector("img")?.alt).toBe("CATAN box cover");
    act(() => hydrated?.unmount());
    server.remove();
  });

  it("tries the image again when a refresh brings another one", () => {
    store = createStore({ webgl: true, weak: true });
    render({ box: { ...BOX, front: { kind: "pending" } } });
    act(() => {
      flatImage()?.dispatchEvent(new Event("error"));
    });
    expect(flatImage()).toBeNull();

    render();

    expect(flatImage()?.getAttribute("src")).toBe(
      "https://cdn.example.com/covers/13.webp"
    );
  });
});

describe("GameBoxViewer's line", () => {
  // Runs the mutation observer's callbacks, which wait for a microtask.
  it("sets the reason a stored verdict gives without a live change, then announces each answer once the visitor presses the switch", async () => {
    localStorage.setItem(
      constants.BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "2d", by: "check" })
    );
    const server = document.createElement("div");
    server.innerHTML = renderToString(viewer());
    // The live region is in the server's HTML, empty, so its first answer is a change to it.
    expect(server.querySelector('[role="status"]')?.textContent).toBe("");
    render();
    const live = container.querySelector('[role="status"]');
    if (live === null) {
      throw new Error("No live region");
    }
    const said: string[] = [];
    const observer = new MutationObserver(() => {
      said.push(live.textContent ?? "");
    });
    observer.observe(live, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    expect(shownLine()).toBe(constants.SLOW_DEVICE_LINE);
    expect(announcedLine()).toBe("");
    await settle();
    expect(said).toEqual([]);

    act(() => switchButton()?.click());
    await settle();
    expect(shownLine()).toBe(constants.LOADING_3D_LINE);
    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["front"] }));
    await settle();
    observer.disconnect();

    expect(shownLine()).toBe(constants.COVER_FAILED_LINE);
    expect(said).toEqual([
      constants.LOADING_3D_LINE,
      constants.COVER_FAILED_LINE,
    ]);
  });

  it("leaves the line out of focus, since every fallback from 3D leaves the switch to take it", () => {
    render();
    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));
    act(() => boxCanvas().focus());

    act(() => lastMount().options?.onFailure?.("no-webgl"));

    const line = container.querySelector('[role="status"]');
    expect(line?.hasAttribute("tabindex")).toBe(false);
    expect(document.activeElement).toBe(switchButton());
  });

  it("holds room for every line it can show, hidden from assistive technology, from the server render on", () => {
    const server = document.createElement("div");
    server.innerHTML = renderToString(viewer());
    render();

    for (const rendered of [server, container]) {
      const lineRoom = rendered.querySelector('[role="status"]')?.parentElement;
      // `LineSizers` lays out each line unseen, its words drawn by the stylesheet.
      const sizers = [...(lineRoom?.querySelectorAll("span") ?? [])];
      expect(sizers).toHaveLength(constants.FLAT_LINES.length);
      for (const sizer of sizers) {
        expect(sizer.className).toContain(styles.lineSizer);
        expect(sizer.getAttribute("aria-hidden")).toBe("true");
      }
    }
    expect(constants.FLAT_LINES).toEqual(
      expect.arrayContaining([
        constants.SLOW_DEVICE_LINE,
        constants.NO_WEBGL_LINE,
        constants.CONTEXT_LOST_LINE,
        constants.LOAD_FAILED_LINE,
        constants.COVER_FAILED_LINE,
        constants.DRAW_FAILED_LINE,
        constants.LOADING_3D_LINE,
        constants.READY_3D_LINE,
      ])
    );
  });

  it("holds the line's room under the square the box stands in, so a larger text size never shrinks the front", () => {
    const server = document.createElement("div");
    server.innerHTML = renderToString(viewer());
    render();

    expect(fakeBox()).not.toBeNull();
    for (const rendered of [server, container]) {
      // The flat front and the 3D box share the square; the line's room is the stage's next row.
      const square =
        rendered.querySelector("img")?.parentElement?.parentElement;
      const lineRoom = rendered.querySelector('[role="status"]')?.parentElement;
      expect(lineRoom?.previousElementSibling).toBe(square);
      expect(square?.contains(lineRoom ?? null)).toBe(false);
      expect(square?.parentElement).toBe(lineRoom?.parentElement);
    }
    expect(fakeBox()?.parentElement?.parentElement).toBe(
      flatImage()?.parentElement?.parentElement
    );
  });
});

describe("GameBoxViewer logging", () => {
  it("logs a box the renderer cannot lay out once, as an error with the game's id", () => {
    render();
    const thrown = new RangeError("A box dimension is zero.");

    act(() => lastMount().options?.onFailure?.("scene-failed", thrown));

    expect(mocks.logError).toHaveBeenCalledExactlyOnceWith({
      message: "Game box scene failed",
      error: thrown,
      fields: { gameId: 13, reason: "scene_failed" },
    });
  });

  it.each(["no-webgl", "context-lost"] as const)(
    "does not log %s, which the visitor's browser decided",
    (reason) => {
      render();

      act(() => lastMount().options?.onFailure?.(reason));

      expect(fakeBox()).toBeNull();
      expect(mocks.logError).not.toHaveBeenCalled();
    }
  );

  it("logs a title card whose painting threw once, as an error with the game's id, and says 3D could not draw the box", () => {
    render({ box: { ...BOX, front: { kind: "card" } } });
    const thrown = new TypeError("context.roundRect is not a function");

    act(() =>
      lastMount().options?.onLoad?.({
        failedArtwork: ["front"],
        frontFailureCause: thrown,
      })
    );

    expect(shownLine()).toBe(constants.DRAW_FAILED_LINE);
    expect(mocks.logError).toHaveBeenCalledExactlyOnceWith({
      message: "Game box title card failed",
      error: thrown,
      fields: { gameId: 13, reason: "title_card_failed" },
    });
  });

  it("says 3D could not draw the box when the title card failed with no cause, such as no 2D canvas context, and logs nothing", () => {
    render({ box: { ...BOX, front: { kind: "card" } } });

    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["front"] }));

    expect(fakeBox()).toBeNull();
    expect(shownLine()).toBe(constants.DRAW_FAILED_LINE);
    expect(mocks.logError).not.toHaveBeenCalled();
  });

  it("does not log a front that failed with no cause, such as a cover that did not load", () => {
    render();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["front"] }));

    expect(shownLine()).toBe(constants.COVER_FAILED_LINE);
    expect(mocks.logError).not.toHaveBeenCalled();
  });
});

/** What the box's square shows in place of the flat front, or undefined where the front shows. */
function awaitingLook(): string | undefined {
  return container.querySelector<HTMLElement>("[data-box-square]")?.dataset
    .awaiting;
}

describe("GameBoxViewer opened within the site", () => {
  it("shows a spinner, not the flat cover, until the 3D box draws", () => {
    render();

    expect(awaitingLook()).toBe("spinner");
    expect(container.querySelector(`.${styles.spinner}`)).not.toBeNull();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(awaitingLook()).toBeUndefined();
    expect(container.querySelector(`.${styles.spinner}`)).toBeNull();
  });

  it("shows the still carried from the collection until the 3D box draws", () => {
    vi.spyOn(travel, "carriedTo").mockReturnValue({
      bggId: 13,
      picture: document.createElement("canvas"),
      isFlat: false,
    });
    render();

    expect(awaitingLook()).toBe("still");
    expect(container.querySelector(`.${styles.still} canvas`)).not.toBeNull();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: [] }));

    expect(container.querySelector(`.${styles.still}`)).toBeNull();
  });

  it("keeps the flat front a flat copy travelled to", () => {
    vi.spyOn(travel, "carriedTo").mockReturnValue({
      bggId: 13,
      picture: null,
      isFlat: true,
    });
    render();

    expect(awaitingLook()).toBeUndefined();
  });

  it("shows the flat cover at once where 3D will not show", () => {
    store = createStore({ webgl: true, weak: true });
    render();

    expect(awaitingLook()).toBeUndefined();
  });

  it("shows the flat cover once 3D fails to load its cover", () => {
    render();

    act(() => lastMount().options?.onLoad?.({ failedArtwork: ["front"] }));

    expect(awaitingLook()).toBeUndefined();
  });

  it("shows the flat cover for a device check that gives no verdict", () => {
    store = new BoxViewStore({
      storage: () => localStorage,
      inspectDevice: () => null,
    });
    render();

    expect(awaitingLook()).toBeUndefined();
  });

  it("keeps the flat cover a server-rendered page shows until the 3D box draws", async () => {
    const { renderToString } = await import("react-dom/server");
    const { hydrateRoot } = await import("react-dom/client");
    act(() => root.unmount());
    container.innerHTML = renderToString(viewer());

    act(() => {
      root = hydrateRoot(container, viewer());
    });

    expect(fakeBox()).not.toBeNull();
    expect(awaitingLook()).toBeUndefined();
  });
});
