// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHEET_QUERY } from "@/components/GameSheet/GameSheet.constants";
import { BoxTravel } from "./BoxTravel";
import { frontInSquare, transformBetween } from "./BoxTravel.data";
import type { ScreenBox } from "./BoxTravel.types";

/** An animation the test finishes by hand, as the browser would once its time is up. */
class FakeAnimation extends EventTarget {
  isCancelled = false;

  constructor(
    readonly element: Element,
    readonly keyframes: Keyframe[],
    readonly options: KeyframeAnimationOptions
  ) {
    super();
  }

  cancel(): void {
    this.isCancelled = true;
  }

  finish(): void {
    this.dispatchEvent(new Event("finish"));
  }
}

const ENTRY: ScreenBox = { left: 40, top: 300, width: 60, height: 80 };
const SQUARE: ScreenBox = { left: 700, top: 120, width: 400, height: 400 };
const STAGE_FRONT: ScreenBox = frontInSquare({ square: SQUARE, aspect: 0.75 });

let animations: FakeAnimation[];
let frames: Array<() => void>;
let boxes: Map<Element, ScreenBox>;
let hiddenElements: Set<Element>;
let isSheet: boolean;
let picture: HTMLCanvasElement | null;
let travel: BoxTravel;
let wallHides: Array<{ element: HTMLElement; hidden: boolean }>;

beforeEach(() => {
  animations = [];
  frames = [];
  vi.stubGlobal("requestAnimationFrame", (callback: () => void) => {
    frames.push(callback);
    return frames.length;
  });
  boxes = new Map();
  hiddenElements = new Set();
  isSheet = false;
  picture = null;
  wallHides = [];
  vi.stubGlobal("innerWidth", 1280);
  vi.stubGlobal("innerHeight", 1000);
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media === SHEET_QUERY && isSheet,
    media,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  Object.defineProperty(HTMLElement.prototype, "animate", {
    configurable: true,
    value(
      this: HTMLElement,
      keyframes: Keyframe[],
      options: KeyframeAnimationOptions
    ) {
      const animation = new FakeAnimation(this, keyframes, options);
      animations.push(animation);
      return animation;
    },
  });
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    function (this: Element) {
      const box = boxes.get(this) ?? { left: 0, top: 0, width: 0, height: 0 };
      return new DOMRect(box.left, box.top, box.width, box.height);
    }
  );
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (
    this: Element
  ) {
    const rects = hiddenElements.has(this) ? [] : [new DOMRect()];
    return Object.assign(rects, { item: () => null });
  });
  const root = document.documentElement.style;
  root.setProperty("--ds-duration-travel", "420ms");
  root.setProperty("--ds-duration-fast", "120ms");
  root.setProperty("--ds-duration-sheet-exit", "200ms");
  root.setProperty("--ds-ease", "cubic-bezier(0.2, 0, 0, 1)");
  travel = new BoxTravel();
  travel.attachWall({
    setHidden: (hide) => wallHides.push(hide),
    pictureOf: () => picture,
  });
});

afterEach(() => {
  travel.cancel();
  document.body.replaceChildren();
  document.documentElement.removeAttribute("style");
  Reflect.deleteProperty(HTMLElement.prototype, "animate");
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Marks `image` loaded, as the browser has it once its file is in. */
function loaded(image: HTMLImageElement): HTMLImageElement {
  Object.defineProperty(image, "complete", { value: true, configurable: true });
  Object.defineProperty(image, "naturalWidth", {
    value: 320,
    configurable: true,
  });
  return image;
}

/**
 * A column entry for game `bggId`, its front at `ENTRY`, and the link to its game: a loaded
 * cover, one still loading, or a title card.
 */
function entry({
  bggId = 13,
  front = "cover",
}: {
  bggId?: number;
  front?: "cover" | "loading" | "card";
} = {}) {
  const item = document.createElement("li");
  item.setAttribute("data-entry-id", String(bggId));
  const link = document.createElement("a");
  link.href = `/u/ann/g/${bggId}-catan`;
  const slot = document.createElement("span");
  slot.id = "front";
  slot.setAttribute("data-box-slot", "");
  slot.style.width = "calc(var(--column-box-inline-size) * 0.75)";
  const cover = document.createElement("img");
  cover.src = `https://cdn.example.com/covers/${bggId}-320.webp`;
  if (front === "card") {
    const card = document.createElement("div");
    card.textContent = "CATAN 1995";
    card.style.opacity = "0";
    slot.append(card);
  } else {
    slot.append(front === "cover" ? loaded(cover) : cover);
  }
  link.append(slot);
  item.append(link);
  document.body.append(item);
  boxes.set(slot, ENTRY);

  return { link, slot, cover };
}

/** The open pane, with the skeleton's square, or the game's stage once it has streamed in. */
function pane({
  stage = null,
}: {
  /** The game the stage shows, and whether its front's image has loaded. */
  stage?: { bggId: number; isLoaded: boolean } | null;
} = {}) {
  const element = document.createElement("div");
  element.setAttribute("data-game-pane", "");
  element.setAttribute("data-open", "");
  element.setAttribute("data-sheet-height", "60");
  const square = document.createElement("div");
  square.setAttribute("data-box-square", "");
  boxes.set(square, SQUARE);
  if (stage === null) {
    element.append(square);
    document.body.append(element);
    return { pane: element, square, front: null, image: null };
  }
  const stageElement = document.createElement("div");
  stageElement.setAttribute("data-box-stage", String(stage.bggId));
  const front = document.createElement("div");
  front.setAttribute("data-box-front", "");
  boxes.set(front, STAGE_FRONT);
  const image = document.createElement("img");
  image.src = `https://cdn.example.com/covers/${stage.bggId}.webp`;
  front.append(stage.isLoaded ? loaded(image) : image);
  square.append(front);
  stageElement.append(square);
  element.append(stageElement);
  document.body.append(element);

  return { pane: element, square, front, image };
}

function copy(): HTMLElement | null {
  return document.querySelector("[data-box-travel-copy]");
}

function lastAnimation(): FakeAnimation {
  const animation = animations.at(-1);
  if (animation === undefined) {
    throw new Error("Nothing animated");
  }
  return animation;
}

function isTravelling(): boolean {
  return document.documentElement.hasAttribute("data-box-travelling");
}

/** A close that leaves the pane to the router, which takes it away later. */
function leaveLater(): void {}

function isCopyShown(): boolean {
  return document.documentElement.hasAttribute("data-box-copy-shown");
}

/** Runs the browser's next frame. */
function nextFrame(): void {
  const due = frames;
  frames = [];
  for (const callback of due) {
    callback();
  }
}

/** Lets the page's mutation observers run. */
async function settleMutations() {
  await Promise.resolve();
}

const TO_STAGE = transformBetween({ from: ENTRY, to: STAGE_FRONT });

describe("BoxTravel's way out", () => {
  it("copies the entry's front where it stands, out of the pointer's way, the tab order and assistive technology, and hides the entry's box and the pane's", () => {
    const { link, slot } = entry();
    pane();

    travel.start({ link, bggId: 13 });

    const travelling = copy();
    expect(travelling?.tagName).toBe("SPAN");
    expect(travelling?.querySelector("img")?.src).toBe(
      "https://cdn.example.com/covers/13-320.webp"
    );
    expect(travelling?.parentElement).toBe(document.body);
    expect(travelling?.style.position).toBe("fixed");
    expect(travelling?.style.left).toBe("40px");
    expect(travelling?.style.top).toBe("300px");
    expect(travelling?.style.width).toBe("60px");
    expect(travelling?.style.height).toBe("80px");
    expect(travelling?.style.pointerEvents).toBe("none");
    expect(travelling?.getAttribute("aria-hidden")).toBe("true");
    expect(travelling?.inert).toBe(true);
    expect(travelling?.id).toBe("");
    expect(travelling?.hasAttribute("data-box-slot")).toBe(false);
    expect(slot.hasAttribute("data-travel-origin")).toBe(true);
    expect(wallHides).toEqual([{ element: slot, hidden: true }]);
    expect(isTravelling()).toBe(true);
  });

  it("flies a still of the box in 3D where the wall draws it, laid as the stage's whole square lies over the front, and keeps it for that game's stage alone", () => {
    const { link } = entry({ front: "loading" });
    pane();
    picture = document.createElement("canvas");
    picture.width = 480;
    picture.height = 480;

    travel.start({ link, bggId: 13 });

    expect(copy()?.querySelector("img")).toBeNull();
    const still = copy()?.querySelector("canvas");
    expect(still?.width).toBe(480);
    expect(still?.style.height).toBe(`${100 / 0.6}%`);
    expect(travel.carriedTo(13)).toEqual({ bggId: 13, picture, isFlat: false });
    expect(travel.carriedTo(822)).toBeNull();
  });

  it("hands a still over to a stage that shows it without waiting for the flat front's image", () => {
    const { link } = entry();
    const { square } = pane({ stage: { bggId: 13, isLoaded: false } });
    square.setAttribute("data-awaiting", "still");
    picture = document.createElement("canvas");
    travel.start({ link, bggId: 13 });

    lastAnimation().finish();

    expect(isTravelling()).toBe(false);
  });

  it("keeps a still over a stage that stays flat until the flat front's image loads", () => {
    const { link } = entry();
    const { image } = pane({ stage: { bggId: 13, isLoaded: false } });
    picture = document.createElement("canvas");
    travel.start({ link, bggId: 13 });

    lastAnimation().finish();
    expect(isTravelling()).toBe(true);

    if (image === null) {
      throw new Error("The stage has no image");
    }
    loaded(image).dispatchEvent(new Event("load"));
    expect(isTravelling()).toBe(false);
  });

  it("says a flat copy goes to the stage where no wall draws the box, only while it is on its way", () => {
    const { link } = entry();
    pane();

    travel.start({ link, bggId: 13 });

    expect(travel.carriedTo(13)).toEqual({
      bggId: 13,
      picture: null,
      isFlat: true,
    });

    travel.cancel();

    expect(travel.carriedTo(13)?.isFlat).toBe(false);
  });

  it("keeps the still with nothing travelling as a game opens in place of another", () => {
    const { link } = entry();
    picture = document.createElement("canvas");

    travel.carry({ link, bggId: 13 });

    expect(copy()).toBeNull();
    expect(travel.carriedTo(13)?.picture).toBe(picture);
  });

  it("copies a title card as the entry shows it, its parts shown though a drawn 3D box hides the entry's own", () => {
    const { link } = entry({ front: "card" });
    pane();

    travel.start({ link, bggId: 13 });

    const card = copy()?.firstElementChild;
    expect(card?.textContent).toBe("CATAN 1995");
    expect(card instanceof HTMLElement && card.style.opacity).toBe("1");
  });

  it("flies on transform alone over the travel's duration to the front's place in the open pane's square", () => {
    const { link } = entry();
    pane();

    travel.start({ link, bggId: 13 });

    expect(lastAnimation().element).toBe(copy());
    expect(lastAnimation().keyframes).toEqual([
      { transform: "none" },
      { transform: TO_STAGE },
    ]);
    expect(lastAnimation().options).toMatchObject({
      duration: 420,
      easing: "cubic-bezier(0.2, 0, 0, 1)",
      fill: "forwards",
    });
  });

  it("aims at where the sheet stands once it settles while it still slides in", () => {
    isSheet = true;
    const { link } = entry();
    const { pane: sheet } = pane();
    // Settled at 60%, the sheet stands 400 px down; mid-slide it is 100 px lower.
    sheet.style.transform = "matrix(1, 0, 0, 1, 0, 500)";

    travel.start({ link, bggId: 13 });

    const target = frontInSquare({
      square: { ...SQUARE, top: SQUARE.top - 100 },
      aspect: 60 / 80,
    });
    expect(lastAnimation().keyframes[1]).toEqual({
      transform: transformBetween({ from: ENTRY, to: target }),
    });
  });

  it("sets off toward where the layout will put the pane before it is on the page, and turns to its square once it appears", async () => {
    const { link } = entry();
    const split = document.createElement("div");
    split.setAttribute("data-collection-split", "");
    const properties: Array<[string, string]> = [
      ["--ds-rail-inline-size", "256px"],
      ["--ds-space-6", "24px"],
      ["--divider-inline-size", "24px"],
      ["--ds-space-2", "8px"],
      ["--split-share", "50"],
    ];
    for (const [property, value] of properties) {
      split.style.setProperty(property, value);
    }
    split.style.setProperty("--ds-page-padding-inline", "16px");
    document.body.append(split);
    boxes.set(split, { left: 176, top: 0, width: 928, height: 3000 });

    travel.start({ link, bggId: 13 });
    const toEstimate = lastAnimation().keyframes[1];
    pane();
    await settleMutations();

    expect(animations).toHaveLength(2);
    expect(toEstimate).not.toEqual(lastAnimation().keyframes[1]);
    expect(lastAnimation().keyframes[1]).toEqual({ transform: TO_STAGE });
    expect(animations[0]?.isCancelled).toBe(true);
  });

  it("hands over once it has landed and the game's front has loaded: the boxes show again under it, and it goes in one step once they show, with no fade", () => {
    const { link, slot } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });
    travel.start({ link, bggId: 13 });

    lastAnimation().finish();

    expect(isTravelling()).toBe(false);
    expect(slot.hasAttribute("data-travel-origin")).toBe(false);
    expect(slot.hasAttribute("data-travel-landed")).toBe(true);
    expect(wallHides.at(-1)).toEqual({ element: slot, hidden: false });
    expect(animations).toHaveLength(1);
    expect(copy()?.isConnected).toBe(true);

    nextFrame();
    expect(copy()?.isConnected).toBe(true);
    nextFrame();

    expect(copy()).toBeNull();
    expect(slot.hasAttribute("data-travel-landed")).toBe(false);
    expect(animations).toHaveLength(1);
    expect(travel.isTravelling).toBe(false);
  });

  it("marks the page's root while any copy is on it, landed and handing over too, so the pane's 3D box shows only once the last has gone", () => {
    const { link } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });
    expect(isCopyShown()).toBe(false);

    travel.start({ link, bggId: 13 });
    expect(isCopyShown()).toBe(true);
    lastAnimation().finish();
    nextFrame();

    expect(isTravelling()).toBe(false);
    expect(isCopyShown()).toBe(true);
    nextFrame();
    expect(isCopyShown()).toBe(false);

    travel.start({ link, bggId: 13 });
    travel.cancel();
    expect(isCopyShown()).toBe(false);
  });

  it("keeps the root's mark for a copy travelling back while the one that came out, handed over, is taken away", () => {
    const { link } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });
    travel.start({ link, bggId: 13 });
    lastAnimation().finish();

    travel.travelBack({ leave: leaveLater });
    nextFrame();
    nextFrame();

    expect(copy()?.isConnected).toBe(true);
    expect(isCopyShown()).toBe(true);
  });

  it("waits at the stage for a game still on its way, and hands over once its front loads", async () => {
    const { link } = entry();
    travel.start({ link, bggId: 13 });
    const { image } = pane({ stage: { bggId: 13, isLoaded: false } });
    await settleMutations();
    lastAnimation().finish();

    expect(isTravelling()).toBe(true);

    if (image === null) {
      throw new Error("No front");
    }
    loaded(image).dispatchEvent(new Event("load"));

    expect(isTravelling()).toBe(false);
    nextFrame();
    nextFrame();
    expect(copy()).toBeNull();
  });

  it("waits on the pane's skeleton for as long as the game is on its way", () => {
    vi.useFakeTimers();
    const { link } = entry();
    pane();
    travel.start({ link, bggId: 13 });
    lastAnimation().finish();

    vi.advanceTimersByTime(10_000);

    expect(isTravelling()).toBe(true);
    expect(animations).toHaveLength(1);
  });

  it("fades 1.5 s after landing on a pane that shows no square, as on a failure, the entry's box showing again only once it has gone", () => {
    vi.useFakeTimers();
    const { link, slot } = entry();
    const { square } = pane();
    travel.start({ link, bggId: 13 });
    lastAnimation().finish();
    square.remove();

    vi.advanceTimersByTime(1499);
    expect(isTravelling()).toBe(true);
    vi.advanceTimersByTime(1);

    const fading = lastAnimation();
    expect(fading.keyframes).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    expect(slot.hasAttribute("data-travel-origin")).toBe(true);
    expect(wallHides.at(-1)).toEqual({ element: slot, hidden: true });

    fading.finish();
    expect(copy()).toBeNull();
    expect(slot.hasAttribute("data-travel-origin")).toBe(false);
    expect(wallHides.at(-1)).toEqual({ element: slot, hidden: false });
  });

  it("stops a fade that is cancelled, which then leaves a newer copy's marks alone", () => {
    vi.useFakeTimers();
    const { link, slot } = entry();
    const { square } = pane();
    travel.start({ link, bggId: 13 });
    lastAnimation().finish();
    square.remove();
    vi.advanceTimersByTime(1500);
    const fading = lastAnimation();

    travel.cancel();
    pane();
    travel.start({ link, bggId: 13 });
    fading.finish();

    expect(fading.isCancelled).toBe(true);
    expect(slot.hasAttribute("data-travel-origin")).toBe(true);
    expect(document.documentElement.hasAttribute("data-box-travelling")).toBe(
      true
    );
    expect(copy()?.isConnected).toBe(true);
  });

  it("goes back to its entry from where it is when the game is cancelled on its way, the entry's box showing once it lands", () => {
    const { link, slot } = entry();
    pane();
    travel.start({ link, bggId: 13 });
    const out = lastAnimation();

    travel.recall();

    expect(out.isCancelled).toBe(true);
    expect(copy()?.isConnected).toBe(true);
    expect(lastAnimation().keyframes[1]).toEqual({
      transform: transformBetween({ from: ENTRY, to: ENTRY }),
    });
    expect(slot.hasAttribute("data-travel-origin")).toBe(true);
    lastAnimation().finish();
    expect(slot.hasAttribute("data-travel-origin")).toBe(false);
    nextFrame();
    nextFrame();
    expect(copy()).toBeNull();
  });

  it("takes a copy that is not on its way out away at once when the game is cancelled", () => {
    const { link } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });
    travel.travelBack({ leave: leaveLater });
    travel.recall();
    expect(copy()).toBeNull();

    travel.start({ link, bggId: 13 });
    lastAnimation().finish();
    travel.recall();
    expect(copy()).toBeNull();
  });

  it("travels nothing under reduced motion, from an entry whose cover has not loaded, or from one off screen", () => {
    pane();
    document.documentElement.style.setProperty("--ds-duration-travel", "0ms");
    travel.start({ link: entry().link, bggId: 13 });
    document.documentElement.style.setProperty("--ds-duration-travel", "420ms");
    travel.start({ link: entry({ front: "loading" }).link, bggId: 13 });
    const { link, slot } = entry();
    boxes.set(slot, { ...ENTRY, top: 1200 });
    travel.start({ link, bggId: 13 });

    expect(animations).toHaveLength(0);
    expect(copy()).toBeNull();
    expect(isTravelling()).toBe(false);
  });

  it("travels nothing from a spine standing alone, which shows no front", () => {
    pane();
    const { link, slot } = entry();
    slot.removeAttribute("data-box-slot");

    travel.start({ link, bggId: 13 });

    expect(animations).toHaveLength(0);
  });

  it("hides its box on a 3D wall that mounts again mid-flight", () => {
    const { link, slot } = entry();
    pane();
    travel.start({ link, bggId: 13 });
    const hides: Array<{ element: HTMLElement; hidden: boolean }> = [];

    travel.attachWall({
      setHidden: (hide) => hides.push(hide),
      pictureOf: () => null,
    });

    expect(hides).toEqual([{ element: slot, hidden: true }]);
  });

  it("travels nothing, hiding nothing, where the browser cannot animate", () => {
    const { link, slot } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });
    Reflect.deleteProperty(HTMLElement.prototype, "animate");

    travel.start({ link, bggId: 13 });
    travel.travelBack({ leave: leaveLater });

    expect(copy()).toBeNull();
    expect(slot.hasAttribute("data-travel-origin")).toBe(false);
    expect(isTravelling()).toBe(false);
  });

  it("cancels at once, leaving no copy, mark, hidden box or watcher behind", async () => {
    const disconnect = vi.spyOn(MutationObserver.prototype, "disconnect");
    const abort = vi.spyOn(AbortController.prototype, "abort");
    const { link, slot } = entry();
    travel.start({ link, bggId: 13 });

    travel.cancel();
    pane();
    await settleMutations();

    expect(copy()).toBeNull();
    expect(slot.hasAttribute("data-travel-origin")).toBe(false);
    expect(wallHides.at(-1)).toEqual({ element: slot, hidden: false });
    expect(isTravelling()).toBe(false);
    expect(animations).toHaveLength(1);
    expect(animations[0]?.isCancelled).toBe(true);
    expect(disconnect).toHaveBeenCalledOnce();
    expect(abort).toHaveBeenCalledOnce();
  });

  it("copies the entry's own front, not that of an entry nested in it, as an expansion's line", () => {
    const { link, slot } = entry();
    const nested = document.createElement("li");
    nested.setAttribute("data-entry-id", "926");
    const nestedSlot = document.createElement("span");
    nestedSlot.setAttribute("data-box-slot", "");
    nestedSlot.textContent = "Seafarers";
    nested.append(nestedSlot);
    slot.before(nested);
    boxes.set(nestedSlot, ENTRY);
    pane();

    travel.start({ link, bggId: 13 });

    expect(copy()?.textContent).toBe("");
    expect(copy()?.querySelector("img")).not.toBeNull();
  });

  it("aims past a pane the router keeps hidden, at the one that shows", () => {
    const { link } = entry();
    const { pane: hiddenPane, square: hiddenSquare } = pane();
    hiddenElements.add(hiddenPane);
    boxes.set(hiddenSquare, { left: 0, top: 0, width: 10, height: 10 });
    pane();

    travel.start({ link, bggId: 13 });

    expect(lastAnimation().keyframes[1]).toEqual({ transform: TO_STAGE });
  });
});

/** A title card's name and year, sized as `TitleCard` sizes them, inside `parent`. */
function cardIn({
  parent,
  name,
  year,
}: {
  parent: HTMLElement;
  name: string;
  year: string;
}): { name: HTMLElement; year: HTMLElement } {
  const card = document.createElement("div");
  const nameSpan = document.createElement("span");
  nameSpan.setAttribute("data-card-part", "name");
  // Sizes in the card's own units, as `cardFontSizes`'s `front` gives them; in pixels here,
  // which jsdom keeps as written.
  nameSpan.setAttribute("data-card-front-size", "11px");
  nameSpan.style.fontSize = name;
  const yearSpan = document.createElement("span");
  yearSpan.setAttribute("data-card-part", "year");
  yearSpan.setAttribute("data-card-front-size", "7px");
  yearSpan.style.fontSize = year;
  card.append(nameSpan, yearSpan);
  parent.replaceChildren(card);

  return { name: nameSpan, year: yearSpan };
}

describe("BoxTravel's title card text", () => {
  it("takes the stage's sizes on its way out, in the card's own units, so it lands looking as the stage's front does", () => {
    const { link, slot } = entry();
    cardIn({ parent: slot, name: "max(1rem, 15cqmin)", year: "14px" });
    pane();

    travel.start({ link, bggId: 13 });

    const parts = copy()?.querySelectorAll<HTMLElement>("[data-card-part]");
    expect([...(parts ?? [])].map((part) => part.style.fontSize)).toEqual([
      "11px",
      "7px",
    ]);
  });

  it("takes the entry's own proportions on its way back, so it lands looking as the entry does", () => {
    // As the view's stylesheet hides the front a box travels away from.
    const hiding = document.createElement("style");
    hiding.textContent =
      "[data-box-slot][data-travel-origin] > * { opacity: 0 }";
    document.head.append(hiding);
    const { slot } = entry();
    cardIn({ parent: slot, name: "18px", year: "12px" });
    const { front } = pane({ stage: { bggId: 13, isLoaded: true } });
    if (front === null) {
      throw new Error("No front");
    }
    cardIn({ parent: front, name: "11px", year: "7px" });

    travel.travelBack({ leave: leaveLater });

    // The entry's shorter side is 60 px, the stage front's `STAGE_FRONT.width`.
    const scale = Math.min(STAGE_FRONT.width, STAGE_FRONT.height) / 60;
    const parts = copy()?.querySelectorAll<HTMLElement>("[data-card-part]");
    expect([...(parts ?? [])].map((part) => part.style.fontSize)).toEqual([
      `${18 * scale}px`,
      `${12 * scale}px`,
    ]);
    hiding.remove();
  });

  it("takes the entry's own sizes again as a cancelled game sends the copy back", () => {
    const hiding = document.createElement("style");
    hiding.textContent =
      "[data-box-slot][data-travel-origin] > * { opacity: 0 }";
    document.head.append(hiding);
    const { link, slot } = entry();
    cardIn({ parent: slot, name: "18px", year: "12px" });
    pane();
    travel.start({ link, bggId: 13 });

    travel.recall();

    const parts = copy()?.querySelectorAll<HTMLElement>("[data-card-part]");
    expect([...(parts ?? [])].map((part) => part.style.fontSize)).toEqual([
      "18px",
      "12px",
    ]);
    hiding.remove();
  });

  it("keeps the stage's sizes on its way back to a front the 3D wall draws over", () => {
    const { slot } = entry();
    cardIn({ parent: slot, name: "18px", year: "12px" });
    slot.setAttribute("data-box-drawn", "");
    const { front } = pane({ stage: { bggId: 13, isLoaded: true } });
    if (front === null) {
      throw new Error("No front");
    }
    cardIn({ parent: front, name: "11px", year: "7px" });

    travel.travelBack({ leave: leaveLater });

    expect(
      copy()?.querySelector<HTMLElement>('[data-card-part="name"]')?.style
        .fontSize
    ).toBe("11px");
  });

  it("marks the page's root for the two frames after the last copy goes, for the pane's 3D box to start its swing over from the front", () => {
    const { link } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });
    travel.start({ link, bggId: 13 });
    lastAnimation().finish();
    nextFrame();
    nextFrame();

    const root = document.documentElement;
    expect(root.hasAttribute("data-box-copy-gone")).toBe(true);
    expect(root.hasAttribute("data-box-copy-shown")).toBe(false);
    nextFrame();
    nextFrame();
    expect(root.hasAttribute("data-box-copy-gone")).toBe(false);
  });
});

describe("BoxTravel's way back", () => {
  it("sends nothing back from a stage the sheet's pull has carried off screen, the sheet taking the box away", () => {
    const { slot } = entry();
    const { front } = pane({ stage: { bggId: 13, isLoaded: true } });
    if (front === null) {
      throw new Error("No front");
    }
    boxes.set(front, { ...STAGE_FRONT, top: 1200 });
    const leave = vi.fn();

    travel.travelBack({ leave });

    expect(leave).toHaveBeenCalledOnce();
    expect(copy()).toBeNull();
    expect(slot.hasAttribute("data-travel-origin")).toBe(false);
  });

  it("shows the copy from the first frame of a close, with no fade in, so a box always shows as the pane's goes", () => {
    entry();
    pane({ stage: { bggId: 13, isLoaded: true } });

    travel.travelBack({ leave: leaveLater });

    expect(copy()?.style.opacity).toBe("1");
    expect(
      animations.some((animation) =>
        animation.keyframes.some((frame) => frame.opacity === 0)
      )
    ).toBe(false);
  });

  it("sends a copy of the stage's front back to the entry over the travel's duration, the entry's box hidden until it lands", () => {
    const { slot } = entry();
    const { pane: element } = pane({ stage: { bggId: 13, isLoaded: true } });

    travel.travelBack({ leave: leaveLater });

    expect(copy()?.querySelector("img")?.src).toBe(
      "https://cdn.example.com/covers/13.webp"
    );
    expect(copy()?.hasAttribute("data-box-front")).toBe(false);
    expect(copy()?.style.left).toBe(`${STAGE_FRONT.left}px`);
    expect(lastAnimation().keyframes).toEqual([
      { transform: "none" },
      { transform: transformBetween({ from: STAGE_FRONT, to: ENTRY }) },
    ]);
    expect(lastAnimation().options.duration).toBe(420);
    expect(slot.hasAttribute("data-travel-origin")).toBe(true);
    expect(wallHides).toEqual([{ element: slot, hidden: true }]);
    expect(isTravelling()).toBe(true);

    // The router takes the pane away as the game closes.
    element.remove();
    lastAnimation().finish();

    expect(slot.hasAttribute("data-travel-origin")).toBe(false);
    expect(wallHides.at(-1)).toEqual({ element: slot, hidden: false });
    nextFrame();
    nextFrame();
    expect(copy()).toBeNull();
    expect(animations).toHaveLength(1);
  });

  it("measures the stage's front before the close takes the pane away and the entry after it, landing where the entry rests once the split has closed", () => {
    const { slot } = entry();
    const { pane: element, front } = pane({
      stage: { bggId: 13, isLoaded: true },
    });
    const rested = { ...ENTRY, left: 240 };

    travel.travelBack({
      leave: () => {
        // Gone from the layout, as the closing mark takes it.
        hiddenElements.add(element);
        if (front !== null) {
          boxes.set(front, { left: 0, top: 0, width: 0, height: 0 });
        }
        boxes.set(slot, rested);
      },
    });

    expect(copy()?.style.left).toBe(`${STAGE_FRONT.left}px`);
    expect(animations).toHaveLength(1);
    expect(lastAnimation().keyframes[1]).toEqual({
      transform: transformBetween({ from: STAGE_FRONT, to: rested }),
    });
  });

  it("closes once, whether a copy travels back, one is already on its way back, one on its way out turns back, or none can travel", () => {
    const leave = vi.fn();
    const { link } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });

    travel.travelBack({ leave });
    expect(leave).toHaveBeenCalledOnce();
    travel.travelBack({ leave });
    expect(leave).toHaveBeenCalledTimes(2);
    travel.cancel();
    travel.start({ link, bggId: 13 });
    travel.travelBack({ leave });
    expect(leave).toHaveBeenCalledTimes(3);
    travel.cancel();
    document.documentElement.style.setProperty("--ds-duration-travel", "0ms");
    travel.travelBack({ leave });

    expect(leave).toHaveBeenCalledTimes(4);
    expect(copy()).toBeNull();
  });

  it("travels back over the sheet's exit below 1200 px, landing as the sheet slides away", () => {
    isSheet = true;
    entry();
    pane({ stage: { bggId: 13, isLoaded: true } });

    travel.travelBack({ leave: leaveLater });

    expect(lastAnimation().options.duration).toBe(200);
  });

  it("turns toward the entry as the collection lays itself out again around the closed pane", async () => {
    const { slot } = entry();
    const { pane: element } = pane({ stage: { bggId: 13, isLoaded: true } });
    travel.travelBack({ leave: leaveLater });

    const moved = { ...ENTRY, left: 240 };
    boxes.set(slot, moved);
    element.removeAttribute("data-open");
    await settleMutations();

    expect(animations).toHaveLength(2);
    expect(lastAnimation().keyframes[1]).toEqual({
      transform: transformBetween({ from: STAGE_FRONT, to: moved }),
    });
  });

  it("sends nothing back under reduced motion, to an entry not shown or off screen, or from a game still streaming", () => {
    const { slot } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });
    document.documentElement.style.setProperty("--ds-duration-travel", "0ms");
    travel.travelBack({ leave: leaveLater });
    document.documentElement.style.setProperty("--ds-duration-travel", "420ms");
    boxes.set(slot, { ...ENTRY, top: -200 });
    travel.travelBack({ leave: leaveLater });
    hiddenElements.add(slot);
    travel.travelBack({ leave: leaveLater });
    document.body.replaceChildren();
    entry();
    pane();
    travel.travelBack({ leave: leaveLater });

    expect(animations).toHaveLength(0);
    expect(isTravelling()).toBe(false);
  });

  it("goes on with a copy already on its way back, and turns one on its way out, or waiting at the stage, back to its entry from where it is", () => {
    const { link } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });
    travel.travelBack({ leave: leaveLater });
    travel.travelBack({ leave: leaveLater });
    expect(animations).toHaveLength(1);
    expect(document.querySelectorAll("[data-box-travel-copy]")).toHaveLength(1);

    travel.cancel();
    travel.start({ link, bggId: 13 });
    const out = lastAnimation();
    travel.travelBack({ leave: leaveLater });

    expect(out.isCancelled).toBe(true);
    expect(copy()?.isConnected).toBe(true);
    expect(lastAnimation().keyframes[1]).toEqual({
      transform: transformBetween({ from: ENTRY, to: ENTRY }),
    });

    // Landed and waiting on the skeleton for the game, as when Escape follows its landing.
    travel.cancel();
    document.querySelector("[data-game-pane]")?.remove();
    pane();
    travel.start({ link, bggId: 13 });
    lastAnimation().finish();
    expect(copy()?.isConnected).toBe(true);
    travel.travelBack({ leave: leaveLater });

    expect(lastAnimation().keyframes[1]).toEqual({
      transform: transformBetween({ from: ENTRY, to: ENTRY }),
    });
    expect(isTravelling()).toBe(true);
  });

  it("travels back though the copy that came out is still going over the stage", () => {
    const { link } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });
    travel.start({ link, bggId: 13 });
    lastAnimation().finish();
    const fading = copy();

    travel.travelBack({ leave: leaveLater });

    expect(fading?.isConnected).toBe(false);
    expect(copy()?.querySelector("img")?.src).toBe(
      "https://cdn.example.com/covers/13.webp"
    );
    expect(isTravelling()).toBe(true);
  });

  it("gives way at once to a game opened as it travels back", () => {
    const { link } = entry();
    pane({ stage: { bggId: 13, isLoaded: true } });
    travel.travelBack({ leave: leaveLater });
    const back = copy();

    travel.start({ link, bggId: 13 });

    expect(back?.isConnected).toBe(false);
    expect(document.querySelectorAll("[data-box-travel-copy]")).toHaveLength(1);
  });
});
