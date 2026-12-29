// @vitest-environment jsdom

import { act, Fragment, StrictMode, use } from "react";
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

const navigation = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({
  useParams: () => ({ uId: "ann", gId: "2-bravo" }),
  useRouter: () => ({ push: navigation.push }),
}));

const { GamePane } = await import(
  "@/components/CollectionSplit/GamePane.component"
);
const { SheetStoreContext, slideSheetIn } = await import("./GameSheet.hooks");
const { SheetStore } = await import("./SheetStore");
const { BoxTravel } = await import("@/components/BoxTravel/BoxTravel");
const { BoxTravelContext } = await import(
  "@/components/BoxTravel/BoxTravel.hooks"
);
const { SHEET_QUERY } = await import("./GameSheet.constants");
const { ClosePaneContext, GameOpeningContext } = await import(
  "@/components/CollectionSplit/CollectionSplit.hooks"
);
const { GameOpening } = await import(
  "@/components/CollectionSplit/GameOpening"
);

/** The window's height in jsdom, so the sheet's heights are 35%, 60% and 92% of it. */
const VIEWPORT_PX = 1000;

let container: HTMLDivElement;
let root: Root;
let store: InstanceType<typeof SheetStore>;
let opening: InstanceType<typeof GameOpening>;
let travel: InstanceType<typeof BoxTravel>;
let animate: ReturnType<typeof vi.fn>;

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  navigation.push.mockReset();
  window.history.replaceState(null, "", "/u/ann/g/2-bravo?sort=year");
  vi.stubGlobal("innerHeight", VIEWPORT_PX);
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media === SHEET_QUERY,
    media,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  Object.defineProperty(HTMLElement.prototype, "setPointerCapture", {
    value: () => undefined,
    configurable: true,
  });
  store = new SheetStore();
  opening = new GameOpening();
  travel = new BoxTravel();
  animate = vi.fn();
  Object.defineProperty(HTMLElement.prototype, "animate", {
    value: animate,
    configurable: true,
  });
  document.documentElement.style.setProperty("--ds-duration-sheet", "320ms");
  document.documentElement.style.setProperty("--sheet-shown", "60dvh");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  Reflect.deleteProperty(HTMLElement.prototype, "setPointerCapture");
  Reflect.deleteProperty(HTMLElement.prototype, "animate");
  Reflect.deleteProperty(HTMLElement.prototype, "getAnimations");
  document.documentElement.style.removeProperty("--ds-duration-sheet");
  document.documentElement.style.removeProperty("--sheet-shown");
  document.documentElement.style.removeProperty("--ds-duration-sheet-exit");
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function useCloseClick(): () => void {
  const close = use(ClosePaneContext);

  return () => close();
}

/** Closes the pane as a pointer's press on a control in it does. */
function CloseButton() {
  const handleClick = useCloseClick();

  return (
    <button type="button" data-close="" onClick={handleClick}>
      Close
    </button>
  );
}

/** The sheet showing `title`, a page of its own per title, as the router keeps one per game. */
function render(title = "Bravo", { isStrict = false } = {}) {
  const Wrapper = isStrict ? StrictMode : Fragment;
  act(() => {
    root.render(
      <Wrapper>
        <GameOpeningContext value={opening}>
          <SheetStoreContext value={store}>
            <BoxTravelContext value={travel}>
              <GamePane key={title}>
                <h1 tabIndex={-1}>{title}</h1>
                <a href="/u/ann/g/3-charlie?sort=year">Next</a>
                <CloseButton />
              </GamePane>
            </BoxTravelContext>
          </SheetStoreContext>
        </GameOpeningContext>
      </Wrapper>
    );
  });
}

function sheet(): HTMLElement {
  const element = container.querySelector<HTMLElement>("[data-game-pane]");
  if (element === null) {
    throw new Error("No sheet");
  }

  return element;
}

function handle(): HTMLButtonElement {
  const element = container.querySelector<HTMLButtonElement>(
    'button[aria-label="Resize the game sheet"]'
  );
  if (element === null) {
    throw new Error("No handle");
  }

  return element;
}

function pointer({
  type,
  clientY,
  timeStamp = 0,
}: {
  type: string;
  clientY: number;
  timeStamp?: number;
}): void {
  const event = new PointerEvent(type, {
    bubbles: true,
    cancelable: true,
    button: 0,
    clientY,
    pointerId: 1,
    isPrimary: true,
  });
  // From a second in, since React reads a time stamp of 0 as none and takes the clock's.
  Object.defineProperty(event, "timeStamp", { value: 1000 + timeStamp });
  act(() => {
    handle().dispatchEvent(event);
  });
}

function press(key: string): void {
  act(() => {
    handle().dispatchEvent(
      new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true })
    );
  });
}

/** Closes the sheet by a pointer, which slides it out. */
function closeByPointer(): void {
  act(() => {
    sheet().querySelector<HTMLButtonElement>("[data-close]")?.click();
  });
}

/** Slides out on the exit duration the stylesheet gives, 200 ms, with the clock under the test's hand. */
function slideOutSlowly(): void {
  vi.useFakeTimers();
  document.documentElement.style.setProperty(
    "--ds-duration-sheet-exit",
    "200ms"
  );
}

function wait(durationMs: number): void {
  act(() => {
    vi.advanceTimersByTime(durationMs);
  });
}

/** Drags the handle from 400 px down by `dragPx` over `durationMs`, then releases it. */
function drag({ dragPx, durationMs }: { dragPx: number; durationMs: number }) {
  pointer({ type: "pointerdown", clientY: 400, timeStamp: 0 });
  pointer({
    type: "pointermove",
    clientY: 400 + dragPx / 2,
    timeStamp: durationMs / 2,
  });
  pointer({
    type: "pointermove",
    clientY: 400 + dragPx,
    timeStamp: durationMs,
  });
  pointer({ type: "pointerup", clientY: 400 + dragPx, timeStamp: durationMs });
  act(() => {
    handle().click();
  });
}

/** A tap on the handle: a press and a release where it pressed, then the click. */
function tap() {
  pointer({ type: "pointerdown", clientY: 400, timeStamp: 2000 });
  pointer({ type: "pointerup", clientY: 400, timeStamp: 2050 });
  act(() => {
    handle().dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })
    );
  });
}

/** Enter on the handle, which a button turns into a click. */
function enter() {
  press("Enter");
  act(() => {
    handle().click();
  });
}

describe("The game sheet's slide", () => {
  it("slides up from the window's foot when the visitor opens it, on the sheet's duration", () => {
    opening.record({ source: "view", focused: null });

    render();

    expect(animate).toHaveBeenCalledOnce();
    expect(animate.mock.calls[0]?.[0]?.[0]).toEqual({
      transform: "translateY(100%)",
    });
    expect(animate.mock.calls[0]?.[1]).toMatchObject({ duration: 320 });
  });

  it("slides once to its resting height when its effect runs twice, the second run taking the first slide over from where it was", () => {
    const slides: {
      playState: string;
      currentTime: number | null;
      cancel: () => void;
    }[] = [];
    // The first slide has run 40 ms when the second run starts; a new slide starts at 0.
    animate.mockImplementation(() => {
      const slide = {
        playState: "running",
        currentTime: slides.length === 0 ? 40 : 0,
        cancel() {
          this.playState = "idle";
        },
      };
      slides.push(slide);
      return slide;
    });
    opening.record({ source: "view", focused: null });
    render("Bravo", { isStrict: true });

    expect(animate).toHaveBeenCalledTimes(2);
    for (const call of animate.mock.calls) {
      expect(call[0]?.[1]).toEqual({
        transform: "translateY(calc(100dvh - 60dvh))",
      });
    }
    expect(slides[0]?.playState).toBe("idle");
    expect(slides[1]?.playState).toBe("running");
    expect(slides[1]?.currentTime).toBe(40);
  });

  it("takes its own running slide over from where it is when asked to slide again, ending at its resting height", () => {
    const slides: {
      playState: string;
      currentTime: number;
      cancel: () => void;
    }[] = [];
    animate.mockImplementation(() => {
      const slide = {
        playState: "running",
        currentTime: 0,
        cancel() {
          this.playState = "idle";
        },
      };
      slides.push(slide);
      return slide;
    });
    const element = document.createElement("div");
    document.body.append(element);
    slideSheetIn(element);
    const first = slides[0];
    if (first === undefined) {
      throw new Error("No slide");
    }
    first.currentTime = 90;

    slideSheetIn(element);

    expect(first.playState).toBe("idle");
    expect(slides[1]?.currentTime).toBe(90);
    expect(animate.mock.calls[1]?.[0]?.[1]).toEqual({
      transform: "translateY(calc(100dvh - 60dvh))",
    });
    element.remove();
  });

  it("shows in place on a page that loads with the game open", () => {
    render();

    expect(animate).not.toHaveBeenCalled();
  });

  it("swaps in place, with no slide, when another game takes its place", () => {
    opening.record({ source: "view", focused: null });
    render();

    render("Charlie");

    expect(animate).toHaveBeenCalledOnce();
  });

  it("carries the slide on from where it was when the game's page takes over from its skeleton mid-slide", () => {
    const slides: { playState: string; currentTime: number | null }[] = [];
    animate.mockImplementation(() => {
      const slide = { playState: "running", currentTime: 0 };
      slides.push(slide);
      return slide;
    });
    opening.record({ source: "view", focused: null });
    render("Skeleton");
    const first = slides[0];
    if (first === undefined) {
      throw new Error("No slide");
    }
    first.currentTime = 120;

    render("Bravo");

    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[1]?.[0]?.[0]).toEqual({
      transform: "translateY(100%)",
    });
    expect(slides[1]?.currentTime).toBe(120);
  });

  it("swaps in place, with no slide, for another game once the first has slid in", () => {
    animate.mockImplementation(() => ({
      playState: "finished",
      currentTime: 320,
    }));
    opening.record({ source: "view", focused: null });
    render();

    render("Charlie");

    expect(animate).toHaveBeenCalledOnce();
  });

  it("lets its slide run on to its height when a tap stops it, leaving no transform of its own", () => {
    Object.defineProperty(HTMLElement.prototype, "getAnimations", {
      value(this: HTMLElement) {
        return [
          {
            commitStyles: () => {
              this.style.transform = "translateY(700px)";
            },
            cancel: () => undefined,
          },
        ];
      },
      configurable: true,
    });
    opening.record({ source: "view", focused: null });
    render();

    pointer({ type: "pointerdown", clientY: 700 });
    pointer({ type: "pointerup", clientY: 700, timeStamp: 50 });

    expect(sheet().style.transform).toBe("");
  });

  it("follows a drag that catches it mid-slide from where it stood, not from its height", () => {
    Object.defineProperty(HTMLElement.prototype, "getAnimations", {
      value: () => [{ cancel: () => undefined }],
      configurable: true,
    });
    render();
    sheet().style.transform = "matrix(1, 0, 0, 1, 0, 600)";

    pointer({ type: "pointerdown", clientY: 610 });
    // The stylesheet turns the transition off, so the place just written holds.
    expect(sheet().hasAttribute("data-dragging")).toBe(true);
    pointer({ type: "pointermove", clientY: 590, timeStamp: 50 });

    expect(sheet().style.transform).toBe("translateY(580px)");
  });

  it("carries a slide on by its start time on the page's timeline, so it runs from its first frame rather than holding still until it starts", () => {
    const slides: {
      playState: string;
      currentTime: number | null;
      startTime: number | null;
      cancel: () => void;
    }[] = [];
    animate.mockImplementation(() => {
      const slide = {
        playState: "running",
        currentTime: slides.length === 0 ? 40 : 0,
        startTime: null,
        cancel() {
          this.playState = "idle";
        },
      };
      slides.push(slide);
      return slide;
    });
    Object.defineProperty(document, "timeline", {
      value: { currentTime: 1000 },
      configurable: true,
    });
    try {
      opening.record({ source: "view", focused: null });
      render("Bravo", { isStrict: true });

      expect(slides[1]?.startTime).toBe(960);
      expect(slides[1]?.currentTime).toBe(0);
    } finally {
      Reflect.deleteProperty(document, "timeline");
    }
  });

  it("slides out from where it stands when it closes while still sliding in", () => {
    const calls: string[] = [];
    animate.mockImplementation(() => ({
      playState: "running",
      currentTime: 60,
      commitStyles: () => {
        calls.push("commit");
        sheet().style.transform = "translateY(700px)";
      },
      cancel: () => calls.push("cancel"),
    }));
    slideOutSlowly();
    opening.record({ source: "view", focused: null });
    render();

    closeByPointer();

    expect(calls).toEqual(["commit", "cancel"]);
    expect(sheet().style.transform).toBe("translateY(100%)");
  });

  it("slides out on its exit duration, shorter than its open, before it closes", () => {
    slideOutSlowly();
    render();

    closeByPointer();

    expect(sheet().style.transform).toBe("translateY(100%)");
    wait(199);
    expect(navigation.push).not.toHaveBeenCalled();
    wait(1);
    expect(navigation.push).toHaveBeenCalledOnce();
  });

  it("closes once on a second Escape while it slides out", () => {
    slideOutSlowly();
    render();

    closeByPointer();
    wait(100);
    press("Escape");
    wait(200);

    expect(navigation.push).toHaveBeenCalledOnce();
  });

  it("cannot be dragged back up once it slides out", () => {
    slideOutSlowly();
    render();

    closeByPointer();
    pointer({ type: "pointerdown", clientY: 700 });
    pointer({ type: "pointermove", clientY: 400, timeStamp: 50 });

    expect(sheet().hasAttribute("data-dragging")).toBe(false);
    expect(sheet().style.transform).toBe("translateY(100%)");
    wait(200);
    expect(navigation.push).toHaveBeenCalledOnce();
  });

  it("takes no step from its handle once it slides out", () => {
    slideOutSlowly();
    render();

    closeByPointer();
    press("ArrowUp");
    act(() => {
      handle().click();
    });

    expect(sheet().getAttribute("data-sheet-height")).toBe("60");
    expect(store.getSnapshot()).toBe(1);
  });

  it("stays with the game the visitor opened while it slid out", () => {
    slideOutSlowly();
    render();

    closeByPointer();
    window.history.replaceState(null, "", "/u/ann/g/3-charlie?sort=year");
    wait(200);

    expect(navigation.push).not.toHaveBeenCalled();
  });

  it("shows in place when a key opens it, and goes at once when a key closes it", () => {
    slideOutSlowly();
    opening.record({ source: "view", focused: null, isByKeyboard: true });
    render();
    expect(animate).not.toHaveBeenCalled();

    press("Escape");

    expect(sheet().hasAttribute("data-sheet-closing")).toBe(false);
    expect(navigation.push).toHaveBeenCalledOnce();
  });

  it("does not move where reduced motion is asked for", () => {
    document.documentElement.style.setProperty("--ds-duration-sheet", "0ms");
    opening.record({ source: "view", focused: null });

    render();

    expect(animate).not.toHaveBeenCalled();
  });
});

describe("The game sheet", () => {
  it("opens at 60% under a handle that names, controls and describes it, and is not modal", () => {
    render();

    expect(sheet().getAttribute("data-sheet-height")).toBe("60");
    expect(handle().getAttribute("aria-controls")).toBe(sheet().id);
    expect(
      document.getElementById(handle().getAttribute("aria-describedby") ?? "")
        ?.textContent
    ).toBe("Game sheet at 60% of the screen");
    expect(sheet().hasAttribute("aria-modal")).toBe(false);
    expect(container.querySelector('[role="dialog"]')).toBeNull();
  });

  it("steps up on Up and down on Down, stopping at the ends", () => {
    render();

    press("ArrowUp");
    expect(sheet().getAttribute("data-sheet-height")).toBe("92");
    press("ArrowUp");
    expect(sheet().getAttribute("data-sheet-height")).toBe("92");
    press("ArrowDown");
    press("ArrowDown");
    press("ArrowDown");
    expect(sheet().getAttribute("data-sheet-height")).toBe("35");
  });

  it("steps up when the handle is activated, and from the top back to the lowest", () => {
    render();

    act(() => {
      handle().click();
    });
    expect(sheet().getAttribute("data-sheet-height")).toBe("92");
    act(() => {
      handle().click();
    });
    expect(sheet().getAttribute("data-sheet-height")).toBe("35");
  });

  it("follows a drag with its transition off, then settles at the nearest height without the click stepping it", () => {
    render();
    pointer({ type: "pointerdown", clientY: 400 });
    pointer({ type: "pointermove", clientY: 300, timeStamp: 500 });

    expect(sheet().hasAttribute("data-dragging")).toBe(true);
    expect(sheet().style.transform).toBe("translateY(300px)");

    pointer({ type: "pointerup", clientY: 300, timeStamp: 1000 });
    act(() => {
      handle().click();
    });

    expect(sheet().getAttribute("data-sheet-height")).toBe("60");
    expect(sheet().hasAttribute("data-dragging")).toBe(false);
    expect(sheet().style.transform).toBe("");
  });

  it("carries a flick one height on", () => {
    render();

    drag({ dragPx: -60, durationMs: 40 });

    expect(sheet().getAttribute("data-sheet-height")).toBe("92");
  });

  /** Notes each transition the sheet is given in place of its own, in order. */
  function watchTransitions(): string[] {
    const given: string[] = [];
    const { style } = sheet();
    const set = vi.spyOn(style, "transition", "set");
    set.mockImplementation((value) => {
      given.push(value);
    });

    return given;
  }

  it("leaves a flick at the pointer's speed, and a slow release to its own transition", () => {
    render();
    const given = watchTransitions();

    drag({ dragPx: -60, durationMs: 40 });

    expect(given).toHaveLength(1);
    expect(given[0]).toMatch(/^transform \d+ms cubic-bezier\(0\.2, /);
    expect(sheet().getAttribute("data-sheet-height")).toBe("92");

    pointer({ type: "pointerdown", clientY: 400, timeStamp: 2000 });
    pointer({ type: "pointermove", clientY: 420, timeStamp: 2100 });
    pointer({ type: "pointerup", clientY: 420, timeStamp: 3000 });
    expect(given).toHaveLength(1);
  });

  it("steps at once for a key, and on its transition for a tap", () => {
    render();
    const given = watchTransitions();

    press("ArrowUp");
    enter();
    expect(given).toEqual(["none", "none"]);
    expect(sheet().getAttribute("data-sheet-height")).toBe("35");

    tap();
    expect(given).toEqual(["none", "none"]);
    expect(sheet().getAttribute("data-sheet-height")).toBe("60");
  });

  it("stays open when the finger turns back up before it lets go below the lowest height", () => {
    render();
    press("ArrowDown");

    pointer({ type: "pointerdown", clientY: 400 });
    pointer({ type: "pointermove", clientY: 560, timeStamp: 500 });
    pointer({ type: "pointermove", clientY: 550, timeStamp: 550 });
    pointer({ type: "pointerup", clientY: 540, timeStamp: 600 });

    expect(navigation.push).not.toHaveBeenCalled();
    expect(sheet().getAttribute("data-sheet-height")).toBe("35");
    expect(sheet().style.transform).toBe("");
  });

  it("closes back to the collection when pulled past its lowest height", () => {
    render();
    press("ArrowDown");

    drag({ dragPx: 120, durationMs: 1000 });

    expect(navigation.push).toHaveBeenCalledWith("/u/ann?sort=year", {
      scroll: false,
    });
  });

  it("sends the game's box back to its entry as a pull closes it, the pane closing at once and the address following once its slide out ends", () => {
    slideOutSlowly();
    const travelBack = vi.spyOn(travel, "travelBack");
    render();
    press("ArrowDown");

    drag({ dragPx: 120, durationMs: 1000 });

    expect(travelBack).toHaveBeenCalled();
    expect(sheet().hasAttribute("data-game-closing")).toBe(true);
    expect(navigation.push).not.toHaveBeenCalled();
    wait(200);
    expect(navigation.push).toHaveBeenCalled();
  });

  it("closes back to the collection on Escape", () => {
    render();

    act(() => {
      handle().dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Escape",
          bubbles: true,
          cancelable: true,
        })
      );
    });

    expect(navigation.push).toHaveBeenCalledWith("/u/ann?sort=year", {
      scroll: false,
    });
  });

  it("keeps its height for the visit as another game takes its place", () => {
    render();
    press("ArrowUp");

    render("Charlie");

    expect(sheet().getAttribute("data-sheet-height")).toBe("92");
  });

  it.each([
    { by: "a tap", activate: tap },
    { by: "Enter", activate: enter },
  ])(
    "steps on the next activation by $by after a drag that no click followed, as a touch drag may not",
    ({ activate }) => {
      render();
      pointer({ type: "pointerdown", clientY: 400 });
      pointer({ type: "pointermove", clientY: 300, timeStamp: 500 });
      pointer({ type: "pointerup", clientY: 300, timeStamp: 1000 });

      activate();

      expect(sheet().getAttribute("data-sheet-height")).toBe("92");
    }
  );

  it("steps nothing for a drag that went past the tap's slop and came back where it started, however late its click", () => {
    vi.useFakeTimers();
    render();
    pointer({ type: "pointerdown", clientY: 400 });
    pointer({ type: "pointermove", clientY: 520, timeStamp: 300 });
    pointer({ type: "pointermove", clientY: 400, timeStamp: 600 });
    pointer({ type: "pointerup", clientY: 400, timeStamp: 900 });

    wait(500);
    act(() => {
      handle().click();
    });

    expect(sheet().getAttribute("data-sheet-height")).toBe("60");
  });

  it("moves focus on the handle to the game's title when the window widens past the sheet's width", () => {
    const listeners: Array<() => void> = [];
    const query = {
      matches: true,
      addEventListener: (eventType: string, listener: () => void) => {
        if (eventType === "change") {
          listeners.push(listener);
        }
      },
      removeEventListener: () => undefined,
    };
    vi.stubGlobal("matchMedia", () => query);
    render();
    act(() => {
      handle().focus();
    });

    query.matches = false;
    act(() => {
      for (const listener of listeners) {
        listener();
      }
    });

    expect(document.activeElement?.textContent).toBe("Bravo");
  });

  it("taps without moving the sheet when the press barely moves", () => {
    render();
    pointer({ type: "pointerdown", clientY: 400 });
    pointer({ type: "pointermove", clientY: 403, timeStamp: 50 });

    expect(sheet().hasAttribute("data-dragging")).toBe(false);

    pointer({ type: "pointerup", clientY: 403, timeStamp: 100 });
    act(() => {
      handle().click();
    });

    expect(sheet().getAttribute("data-sheet-height")).toBe("92");
  });
});
