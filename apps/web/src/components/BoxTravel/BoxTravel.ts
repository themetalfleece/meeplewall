import type { BoxWallHandle } from "@meeplewall/renderer/types";
import { SPLIT_ATTRIBUTE } from "@/components/CollectionSplit/CollectionSplit.constants";
import {
  PANE_ATTRIBUTE,
  SHEET_QUERY,
} from "@/components/GameSheet/GameSheet.constants";
import { durationMs } from "@/components/GameSheet/GameSheet.data";
import {
  BOX_FRONT_ATTRIBUTE,
  BOX_SQUARE_ATTRIBUTE,
  BOX_STAGE_ATTRIBUTE,
  CARD_FRONT_SIZE_ATTRIBUTE,
  CARD_PART_ATTRIBUTE,
  COPY_GONE_ATTRIBUTE,
  COPY_SHOWN_ATTRIBUTE,
  SLOT_DRAWN_ATTRIBUTE,
  TRAVEL_COPY_ATTRIBUTE,
  TRAVEL_LANDED_ATTRIBUTE,
  TRAVEL_ORIGIN_ATTRIBUTE,
  TRAVEL_RETARGET_MIN_MS,
  TRAVEL_SLOT_ATTRIBUTE,
  TRAVEL_WAIT_MS,
  TRAVELLING_ATTRIBUTE,
} from "./BoxTravel.constants";
import {
  estimatedSquare,
  frontInSquare,
  isOnScreen,
  isSameBox,
  pictureOverFront,
  transformBetween,
  translateYOf,
} from "./BoxTravel.data";
import type { CarriedBox, ScreenBox } from "./BoxTravel.types";

/** The wall's part in a travel: a still of the box in 3D, and hiding it while its copy is away. */
type TravelWall = Pick<BoxWallHandle, "setHidden" | "pictureOf">;

/** One box on its way between an entry and the game's stage. */
interface Flight {
  /** Out from the entry to the stage as a game opens, or back to the entry as it closes. */
  direction: "out" | "back";
  bggId: number;
  copy: HTMLElement;
  /** The entry's slot, whose own box hides while the copy is away. */
  slot: HTMLElement;
  /** Where the copy is laid out, which its transform starts from. */
  from: ScreenBox;
  /** The front's width over its height. */
  aspect: number;
  /** Where the copy is headed now. */
  to: ScreenBox;
  durationMs: number;
  /** When it set off, on the clock of `performance.now()`. */
  startedAt: number;
  animation: Animation | null;
  /** Set once the copy has reached `to` and waits for the game. */
  hasLanded: boolean;
  /** Set once it hands over or fades, so nothing aims it again. */
  isEnding: boolean;
  listeners: AbortController;
  observer: MutationObserver | null;
  waitTimer: number | undefined;
  /** The entry's title card text sizes (`entryCardShares`), for a copy sent back to it. */
  entryShares: Map<string, number>;
  /** The fade of a copy that waited in vain, which `cancel` stops. */
  fading: Animation | null;
}

/** Runs `callback` before the browser's next frame, or soon where it draws none. */
function afterFrame(callback: () => void): void {
  if (typeof window.requestAnimationFrame === "function") {
    window.requestAnimationFrame(callback);
    return;
  }
  window.setTimeout(callback, 16);
}

/** Whether the browser animates elements with the Web Animations API, as some test doubles do not. */
function canAnimate(): boolean {
  return typeof HTMLElement.prototype.animate === "function";
}

/** Whether an element takes room on the page: not hidden, as a streamed part waits hidden. */
function isShown(element: Element): boolean {
  return element.getClientRects().length > 0;
}

function boxOf(element: Element): ScreenBox {
  const rect = element.getBoundingClientRect();

  return {
    left: rect.left,
    top: rect.top,
    width: rect.width,
    height: rect.height,
  };
}

function isInWindow(box: ScreenBox): boolean {
  return isOnScreen({
    box,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
  });
}

/** A CSS length in pixels from a custom property, or 0 where it is unset. */
function pixelsOf({
  style,
  property,
}: {
  style: CSSStyleDeclaration;
  property: string;
}): number {
  return Number.parseFloat(style.getPropertyValue(property)) || 0;
}

/** A duration token of the page's root, in milliseconds. */
function tokenMs(property: string): number {
  return durationMs(
    getComputedStyle(document.documentElement).getPropertyValue(property)
  );
}

function isSheetScreen(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia(SHEET_QUERY).matches
  );
}

/** The front of `entry` itself, not of an entry nested in it, as an expansion's line. */
function slotOf(entry: Element): HTMLElement | null {
  for (const slot of entry.querySelectorAll(`[${TRAVEL_SLOT_ATTRIBUTE}]`)) {
    if (
      slot instanceof HTMLElement &&
      slot.closest("[data-entry-id]") === entry
    ) {
      return slot;
    }
  }

  return null;
}

/** The front of game `bggId`'s entry that shows in the view, or null where none does. */
function shownSlotOf(bggId: number): HTMLElement | null {
  for (const entry of document.querySelectorAll(`[data-entry-id="${bggId}"]`)) {
    const slot = slotOf(entry);
    if (slot !== null && isShown(slot)) {
      return slot;
    }
  }

  return null;
}

/** Whether a front's images have all loaded, so a copy of it shows at once; a title card has none. */
function isPainted(front: Element): boolean {
  for (const image of front.querySelectorAll("img")) {
    if (!image.complete || image.naturalWidth === 0) {
      return false;
    }
  }

  return true;
}

/** The open pane: the one shown, as the router keeps the panes it has left hidden. */
function openPane(): HTMLElement | null {
  for (const pane of document.querySelectorAll<HTMLElement>(
    `[${PANE_ATTRIBUTE}][data-open]`
  )) {
    if (isShown(pane)) {
      return pane;
    }
  }

  return null;
}

/** The game's own flat front in the open pane, or null while it streams or another game shows. */
function stageFrontOf(bggId: number): HTMLElement | null {
  const front = openPane()?.querySelector(
    `[${BOX_STAGE_ATTRIBUTE}="${bggId}"] [${BOX_FRONT_ATTRIBUTE}]`
  );

  return front instanceof HTMLElement && isShown(front) ? front : null;
}

/** The game the open pane's stage shows, or null while none does. */
function stagedGame(): number | null {
  const stage = openPane()?.querySelector(`[${BOX_STAGE_ATTRIBUTE}]`);
  const bggId = Number(stage?.getAttribute(BOX_STAGE_ATTRIBUTE));

  return stage === null || stage === undefined || Number.isNaN(bggId)
    ? null
    : bggId;
}

/**
 * A copy of `front` laid out fixed where it stands: hidden from assistive technology, out of the
 * tab order and the pointer's way, with no ids or marks the page's own queries could take, and
 * its parts shown though the original's are hidden under a drawn 3D box.
 */
function copyOf({
  front,
  from,
}: {
  front: HTMLElement;
  from: ScreenBox;
}): HTMLElement {
  const copy = front.cloneNode(true);
  if (!(copy instanceof HTMLElement)) {
    throw new Error("A front copies as an element");
  }
  for (const element of [copy, ...copy.querySelectorAll("*")]) {
    for (const attribute of [
      "id",
      TRAVEL_SLOT_ATTRIBUTE,
      TRAVEL_ORIGIN_ATTRIBUTE,
      BOX_FRONT_ATTRIBUTE,
      "href",
    ]) {
      element.removeAttribute(attribute);
    }
  }
  for (const child of copy.children) {
    if (child instanceof HTMLElement || child instanceof SVGElement) {
      child.style.opacity = "1";
    }
  }
  dressCopy({ copy, from });

  return copy;
}

/**
 * A copy of a box the 3D wall draws, in 3D as the stage draws it at rest: `picture`, the whole
 * stage's square, laid over where the flat front would be, so it lands as the stage's box stands.
 */
function pictureCopy({
  picture,
  from,
}: {
  picture: HTMLCanvasElement;
  from: ScreenBox;
}): HTMLElement {
  const copy = document.createElement("div");
  const over = pictureOverFront(from.width / from.height);
  const image = copyPicture(picture);
  Object.assign(image.style, {
    position: "absolute",
    left: `${over.left}%`,
    top: `${over.top}%`,
    width: `${over.width}%`,
    height: `${over.height}%`,
    maxWidth: "none",
  });
  copy.append(image);
  dressCopy({ copy, from });

  return copy;
}

/** Lays `copy` out fixed at `from`, out of the way of assistive technology and the pointer. */
function dressCopy({
  copy,
  from,
}: {
  copy: HTMLElement;
  from: ScreenBox;
}): void {
  copy.setAttribute("aria-hidden", "true");
  copy.setAttribute(TRAVEL_COPY_ATTRIBUTE, "");
  copy.inert = true;
  Object.assign(copy.style, {
    position: "fixed",
    zIndex: "3",
    left: `${from.left}px`,
    top: `${from.top}px`,
    width: `${from.width}px`,
    height: `${from.height}px`,
    margin: "0",
    opacity: "1",
    pointerEvents: "none",
    transform: "none",
    transformOrigin: "0 0",
  });
}

/**
 * Takes `copy` off the page, and the root's mark with the last copy on it, marking the two frames
 * after it so the pane's 3D box, shown again, starts its swing over from the front.
 */
function removeCopy(copy: HTMLElement): void {
  copy.remove();
  const root = document.documentElement;
  if (
    document.querySelector(`[${TRAVEL_COPY_ATTRIBUTE}]`) !== null ||
    !root.hasAttribute(COPY_SHOWN_ATTRIBUTE)
  ) {
    return;
  }
  root.setAttribute(COPY_GONE_ATTRIBUTE, "");
  root.removeAttribute(COPY_SHOWN_ATTRIBUTE);
  afterFrame(() =>
    afterFrame(() => {
      if (!root.hasAttribute(COPY_SHOWN_ATTRIBUTE)) {
        root.removeAttribute(COPY_GONE_ATTRIBUTE);
      }
    })
  );
}

/** Another canvas with the same picture, since a canvas's clone is blank. */
export function copyPicture(picture: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement("canvas");
  copy.width = picture.width;
  copy.height = picture.height;
  copy.getContext("2d")?.drawImage(picture, 0, 0);

  return copy;
}

/** The shorter side of `element`'s box, in pixels. */
function shorterSideOf(element: Element): number {
  const box = element.getBoundingClientRect();

  return Math.min(box.width, box.height);
}

/**
 * Sizes the title card text of a copy heading out as the game's stage shows it, in the card's own
 * units, so the copy lands looking as the stage's front does.
 */
function sizeCardForStage(copy: HTMLElement): void {
  for (const part of copy.querySelectorAll<HTMLElement>(
    `[${CARD_FRONT_SIZE_ATTRIBUTE}]`
  )) {
    part.style.fontSize = part.getAttribute(CARD_FRONT_SIZE_ATTRIBUTE) ?? "";
  }
}

/**
 * The title card text sizes of the entry's own front, by part, each as a share of the front's
 * shorter side, read before a copy's mark hides the front. A front the 3D wall draws over gives
 * none, since the wall's card shares the stage's sizes.
 */
function entryCardShares(slot: HTMLElement): Map<string, number> {
  const shares = new Map<string, number>();
  const slotSide = shorterSideOf(slot);
  if (slotSide === 0 || slot.hasAttribute(SLOT_DRAWN_ATTRIBUTE)) {
    return shares;
  }
  for (const part of slot.querySelectorAll<HTMLElement>(
    `[${CARD_PART_ATTRIBUTE}]`
  )) {
    const name = part.getAttribute(CARD_PART_ATTRIBUTE);
    const size = Number.parseFloat(getComputedStyle(part).fontSize);
    if (name !== null && Number.isFinite(size)) {
      shares.set(name, size / slotSide);
    }
  }

  return shares;
}

/**
 * Sizes the title card text of a copy heading back as the entry's own front shows it (`shares`),
 * in proportion to the copy's size, so the copy lands looking as the entry does.
 */
function sizeCardForEntry({
  copy,
  copySide,
  shares,
}: {
  copy: HTMLElement;
  /** The copy's shorter side as laid out, before its transform scales it. */
  copySide: number;
  shares: Map<string, number>;
}): void {
  for (const part of copy.querySelectorAll<HTMLElement>(
    `[${CARD_PART_ATTRIBUTE}]`
  )) {
    const share = shares.get(part.getAttribute(CARD_PART_ATTRIBUTE) ?? "");
    if (share !== undefined) {
      part.style.fontSize = `${share * copySide}px`;
    }
  }
}

/**
 * The box travelling between a collection's entry and the game's stage, for one tab.
 *
 * On a plain click that opens a game from the view with no game open, a fixed copy of the entry's
 * front, its loaded cover or its title card, or a still of its box in 3D where the 3D wall draws it, sets
 * off toward where the game's box will stand: the
 * open pane's square, its skeleton's while the game streams, or, before the pane is on the page,
 * where the layout puts it. It moves on transform alone over `--ds-duration-travel`, with the Web
 * Animations API, and turns toward the square again whenever the square moves or appears; in the
 * sheet it aims at where the stage stands once the sheet settles, so it travels with the sheet's
 * own slide. While it travels the entry's own box hides, on the 3D wall too, and the pane's box
 * hides. Its title card's text takes the stage's sizes, so it lands looking as the stage's front
 * does. Once it has landed and the game's own front has loaded, the pane's flat front shows again
 * under it, and the copy goes in one step as it shows; a drawn 3D box stays hidden while any copy
 * is on the page and shows in one step once it has gone, the flat front hidden under it. It waits
 * on the pane's skeleton for as long as the game is on its way; on a pane that shows no square
 * 1.5 s after it landed, as on a failure, it fades, the entry's box showing again once it has
 * gone. A game cancelled on its way sends the copy back from where it is (`recall`).
 *
 * Closing the game while its entry shows sends a copy of the stage's front back to where the
 * entry rests once the pane has gone, over the same duration, or over the sheet's exit as the
 * sheet slides away, turning with the entry as the collection lays itself out again; the entry's
 * box shows once it lands, at once on the flat view or on the 3D wall's next frame, and the copy
 * goes as it does, covering the wall's box until then. Its title card's text takes the entry's
 * own proportions, or the stage's over a front the wall draws.
 *
 * Nothing travels under reduced motion, where the tokens are 0, nor from a front off the screen or
 * with an image not loaded, nor to or from a spine, which shows no front. Another open or a close cancels
 * a travel at once. What the entry showed is kept for the stage (`carriedTo`), so a box last seen in
 * 3D stands there in 3D, still, until the stage's own box draws.
 */
export class BoxTravel {
  #wall: TravelWall | null = null;
  #flight: Flight | null = null;
  #carried: Omit<CarriedBox, "isFlat"> | null = null;

  /** The collection's mounted 3D wall, which hides the box over a travelling entry's slot. */
  attachWall(wall: TravelWall): void {
    this.#wall = wall;
    // A wall that mounts again mid-flight, as after its context is lost, hides the box away.
    const flight = this.#flight;
    if (flight !== null && !flight.isEnding) {
      wall.setHidden({ element: flight.slot, hidden: true });
    }
  }

  detachWall(wall: TravelWall): void {
    if (this.#wall === wall) {
      this.#wall = null;
    }
  }

  /**
   * Keeps the box over the entry `link` sits in as the visitor sees it, for game `bggId`'s stage to
   * show until its own 3D box draws, whether or not a copy travels there.
   */
  carry({ link, bggId }: { link: Element; bggId: number }): void {
    const entry = link.closest("[data-entry-id]");
    const slot = entry === null ? null : slotOf(entry);
    this.#carried = {
      bggId,
      picture: slot === null ? null : this.#pictureOf(slot),
    };
  }

  /** What was carried to game `bggId`'s stage as its link was followed, or null for any other game. */
  carriedTo(bggId: number): CarriedBox | null {
    if (this.#carried?.bggId !== bggId) {
      return null;
    }
    const { picture } = this.#carried;
    const flight = this.#flight;

    return {
      bggId,
      picture,
      isFlat:
        picture === null &&
        flight?.bggId === bggId &&
        flight.direction === "out",
    };
  }

  #pictureOf(slot: HTMLElement): HTMLCanvasElement | null {
    return this.#wall?.pictureOf(slot) ?? null;
  }

  /** Whether a copy is on its way or waiting, for a test. */
  get isTravelling(): boolean {
    return this.#flight !== null;
  }

  /** Sets a copy of the entry `link` sits in off toward game `bggId`'s stage, if it can travel. */
  start({ link, bggId }: { link: Element; bggId: number }): void {
    this.cancel();
    this.carry({ link, bggId });
    const picture = this.carriedTo(bggId)?.picture ?? null;
    const duration = tokenMs("--ds-duration-travel");
    const entry = link.closest("[data-entry-id]");
    const slot = entry === null ? null : slotOf(entry);
    if (
      !canAnimate() ||
      duration === 0 ||
      slot === null ||
      (picture === null && !isPainted(slot))
    ) {
      return;
    }
    const from = boxOf(slot);
    if (!isInWindow(from)) {
      return;
    }

    // Read from the entry as the visitor sees it, before the launch marks it as the copy's
    // origin and the view's stylesheet hides its card; kept for a copy sent back (`recall`).
    const entryShares = entryCardShares(slot);
    const flight = this.#launch({
      direction: "out",
      bggId,
      picture,
      front: slot,
      slot,
      from,
      duration,
      entryShares,
    });
    sizeCardForStage(flight.copy);
    this.#aim({
      flight,
      to: this.#stageTarget(flight.aspect) ?? this.#estimate(flight.aspect),
    });
  }

  /**
   * Closes the open game by `leave`, which takes its pane away, and sends a copy of the game's
   * front back to its entry, if the entry shows once the pane has gone: the front is measured
   * before `leave` runs and the entry after it, so the copy lands where the entry rests once the
   * split has closed. `leave` runs once whether a copy travels or not. A copy already on its way
   * back goes on; one on its way out, or waiting at the stage, turns back from where it is
   * (`recall`). One that has handed over and is going gives way.
   */
  travelBack({ leave }: { leave: () => void }): void {
    const current = this.#flight;
    if (current !== null && !current.isEnding) {
      leave();
      // A copy still on its way out, or waiting at the stage, turns back to its entry from where
      // it is, aimed where the entry rests once the pane has gone.
      if (current.direction === "out") {
        this.recall();
      }
      return;
    }
    this.cancel();
    const bggId = stagedGame();
    const front = bggId === null ? null : stageFrontOf(bggId);
    const isFrontPainted = front !== null && isPainted(front);
    const from = front === null ? null : boxOf(front);
    leave();
    const duration = tokenMs(
      isSheetScreen() ? "--ds-duration-sheet-exit" : "--ds-duration-travel"
    );
    const slot = bggId === null ? null : shownSlotOf(bggId);
    if (
      !canAnimate() ||
      duration === 0 ||
      bggId === null ||
      front === null ||
      from === null ||
      slot === null
    ) {
      return;
    }
    const to = boxOf(slot);
    if (!isInWindow(from) || !isInWindow(to)) {
      return;
    }
    const picture = this.#pictureOf(slot);
    if (picture === null && !isFrontPainted) {
      return;
    }

    // The copy's size before its transform scales it, and the entry's card as the visitor sees
    // it, read before the launch marks the entry as the copy's origin and hides its card.
    const copySide = Math.min(from.width, from.height);
    const entryShares = entryCardShares(slot);
    const flight = this.#launch({
      direction: "back",
      bggId,
      picture,
      front,
      slot,
      from,
      duration,
      entryShares,
    });
    sizeCardForEntry({ copy: flight.copy, copySide, shares: entryShares });
    this.#aim({ flight, to });
  }

  /**
   * Sends a copy on its way out back to its entry from where it is, as a game still on its way
   * is cancelled; the entry's box shows once it lands. Any other copy goes at once.
   */
  recall(): void {
    const flight = this.#flight;
    if (flight === null) {
      return;
    }
    if (
      flight.isEnding ||
      flight.direction !== "out" ||
      !flight.slot.isConnected ||
      !isShown(flight.slot)
    ) {
      this.cancel();
      return;
    }
    flight.direction = "back";
    flight.startedAt = performance.now();
    sizeCardForEntry({
      copy: flight.copy,
      copySide: Math.min(flight.from.width, flight.from.height),
      shares: flight.entryShares,
    });
    this.#aim({ flight, to: boxOf(flight.slot) });
  }

  /** Takes the copy away at once and shows every box it hid. */
  cancel(): void {
    const flight = this.#flight;
    if (flight === null) {
      return;
    }
    this.#flight = null;
    flight.isEnding = true;
    flight.animation?.cancel();
    flight.fading?.cancel();
    removeCopy(flight.copy);
    flight.slot.removeAttribute(TRAVEL_LANDED_ATTRIBUTE);
    this.#release(flight);
  }

  #launch({
    direction,
    bggId,
    picture,
    front,
    slot,
    from,
    duration,
    entryShares,
  }: {
    direction: Flight["direction"];
    bggId: number;
    /** The box in 3D, which travels in place of its flat front, or null for the front. */
    picture: HTMLCanvasElement | null;
    front: HTMLElement;
    slot: HTMLElement;
    from: ScreenBox;
    duration: number;
    entryShares: Map<string, number>;
  }): Flight {
    const copy =
      picture === null
        ? copyOf({ front, from })
        : pictureCopy({ picture, from });
    document.body.append(copy);
    document.documentElement.setAttribute(COPY_SHOWN_ATTRIBUTE, "");
    slot.setAttribute(TRAVEL_ORIGIN_ATTRIBUTE, "");
    this.#wall?.setHidden({ element: slot, hidden: true });
    document.documentElement.setAttribute(TRAVELLING_ATTRIBUTE, "");

    const flight: Flight = {
      direction,
      bggId,
      copy,
      slot,
      from,
      aspect: from.width / from.height,
      to: from,
      durationMs: duration,
      startedAt: performance.now(),
      animation: null,
      hasLanded: false,
      isEnding: false,
      listeners: new AbortController(),
      observer: null,
      waitTimer: undefined,
      entryShares,
      fading: null,
    };
    this.#flight = flight;

    // The pane, its skeleton, the game streaming in, the front's image loading and the
    // collection laying itself out again each change where the copy lands or whether it can
    // hand over.
    const handleChange = () => this.#follow(flight);
    if (typeof MutationObserver === "function") {
      flight.observer = new MutationObserver(handleChange);
      flight.observer.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: true,
        // The router shows a page it kept by its style, and a streamed part by `hidden`.
        attributeFilter: ["data-open", "data-sheet-height", "hidden", "style"],
      });
    }
    document.addEventListener("load", handleChange, {
      capture: true,
      signal: flight.listeners.signal,
    });
    window.addEventListener("resize", handleChange, {
      signal: flight.listeners.signal,
    });

    return flight;
  }

  /** Where the copy heads now: the stage's front on the way out, the entry's on the way back. */
  #targetOf(flight: Flight): ScreenBox | null {
    if (flight.direction === "back") {
      return flight.slot.isConnected ? boxOf(flight.slot) : null;
    }

    return this.#stageTarget(flight.aspect);
  }

  /** The front's place in the open pane's square, as it will stand once a sheet settles. */
  #stageTarget(aspect: number): ScreenBox | null {
    const pane = openPane();
    if (pane === null) {
      return null;
    }
    let square: Element | null = null;
    for (const candidate of pane.querySelectorAll(
      `[${BOX_SQUARE_ATTRIBUTE}]`
    )) {
      if (isShown(candidate)) {
        square = candidate;
        break;
      }
    }
    if (square === null) {
      return null;
    }
    const box = boxOf(square);
    // A sheet still sliding in stands lower than it will: the square is aimed where it settles.
    const settledTop = this.#sheetSettlingOffset(pane);

    return frontInSquare({
      square: { ...box, top: box.top + settledTop },
      aspect,
    });
  }

  /** How far a sheet still moving has to go to settle, or 0 beside the collection. */
  #sheetSettlingOffset(pane: HTMLElement): number {
    if (!isSheetScreen()) {
      return 0;
    }
    const percent = Number(pane.dataset.sheetHeight);
    if (Number.isNaN(percent)) {
      return 0;
    }
    const settled = window.innerHeight * (1 - percent / 100);
    const current = translateYOf(getComputedStyle(pane).transform);

    return settled - current;
  }

  /** Where the layout will put the front before anything of the pane is on the page. */
  #estimate(aspect: number): ScreenBox {
    const root = getComputedStyle(document.documentElement);
    const splitElement = document.querySelector(`[${SPLIT_ATTRIBUTE}]`);
    const isSheet = isSheetScreen();
    const square = estimatedSquare({
      viewportWidth: window.innerWidth,
      viewportHeight: window.innerHeight,
      sheetPercent: isSheet ? this.#sheetPercent() : null,
      pagePaddingPx: pixelsOf({
        style: root,
        property: "--ds-page-padding-inline",
      }),
      split:
        isSheet || splitElement === null ? null : this.#splitOf(splitElement),
    });

    return frontInSquare({ square, aspect });
  }

  #sheetPercent(): number {
    const pane = document.querySelector<HTMLElement>(`[${PANE_ATTRIBUTE}]`);
    const percent = Number(pane?.dataset.sheetHeight);

    return Number.isNaN(percent) || percent === 0 ? 60 : percent;
  }

  /**
   * The split as it stands once a game opens beside the collection: it widens from the
   * collection's own measure to the page's, between the page's side paddings.
   */
  #splitOf(split: Element) {
    const style = getComputedStyle(split);
    const pagePadding = pixelsOf({
      style,
      property: "--ds-page-padding-inline",
    });
    const right = document.documentElement.clientWidth - pagePadding;
    const share = Number.parseFloat(style.getPropertyValue("--split-share"));

    return {
      top: boxOf(split).top,
      right,
      roomPx:
        right -
        pagePadding -
        pixelsOf({ style, property: "--ds-rail-inline-size" }) -
        pixelsOf({ style, property: "--ds-space-6" }) -
        pixelsOf({ style, property: "--divider-inline-size" }),
      share: Number.isNaN(share) ? 50 : share,
      panePaddingPx: pixelsOf({ style, property: "--ds-space-2" }),
      paneEndPaddingPx: pixelsOf({ style, property: "--ds-space-4" }),
    };
  }

  /** Sends the copy from where it is now to `to`, over what is left of its time. */
  #aim({ flight, to }: { flight: Flight; to: ScreenBox }): void {
    const elapsed = performance.now() - flight.startedAt;
    const duration =
      flight.animation === null
        ? flight.durationMs
        : Math.max(TRAVEL_RETARGET_MIN_MS, flight.durationMs - elapsed);
    const current =
      flight.animation === null
        ? "none"
        : getComputedStyle(flight.copy).transform;
    const easing = getComputedStyle(document.documentElement)
      .getPropertyValue("--ds-ease")
      .trim();
    const animation = flight.copy.animate(
      [
        { transform: current },
        { transform: transformBetween({ from: flight.from, to }) },
      ],
      { duration, easing, fill: "forwards" }
    );
    flight.animation?.cancel();
    flight.animation = animation;
    flight.to = to;
    flight.hasLanded = false;
    window.clearTimeout(flight.waitTimer);
    animation.addEventListener("finish", () => this.#land(flight), {
      signal: flight.listeners.signal,
    });
  }

  /** Turns the copy toward its target again if it moved, and hands over once it can. */
  #follow(flight: Flight): void {
    if (flight.isEnding || this.#flight !== flight) {
      return;
    }
    const to = this.#targetOf(flight);
    if (to !== null && !isSameBox({ first: to, second: flight.to })) {
      this.#aim({ flight, to });
      return;
    }
    if (flight.hasLanded && this.#isReady(flight)) {
      this.#handOver(flight);
    }
  }

  #land(flight: Flight): void {
    if (flight.isEnding || this.#flight !== flight) {
      return;
    }
    flight.hasLanded = true;
    if (this.#isReady(flight)) {
      this.#handOver(flight);
      return;
    }
    this.#wait(flight);
  }

  /**
   * Waits at the stage for the game's own front: as long as the open pane shows a square to land
   * on, its skeleton's while the game is on its way, and 1.5 s more once it shows none, as on a
   * failure, before fading.
   */
  #wait(flight: Flight): void {
    flight.waitTimer = window.setTimeout(() => {
      if (flight.isEnding || this.#flight !== flight) {
        return;
      }
      if (this.#stageTarget(flight.aspect) !== null) {
        this.#wait(flight);
        return;
      }
      this.#giveUp(flight);
    }, TRAVEL_WAIT_MS);
  }

  /**
   * Whether the box the copy lands on can show: the entry's always can; the game's own front must
   * show in the open pane with its image loaded, be its title card, or have the carried still over
   * it. A picture was carried to a stage kept flat too, which shows no still.
   */
  #isReady(flight: Flight): boolean {
    if (flight.direction === "back") {
      return true;
    }
    const front = stageFrontOf(flight.bggId);
    if (front === null) {
      return false;
    }
    const square = front.closest<HTMLElement>(`[${BOX_SQUARE_ATTRIBUTE}]`);

    return square?.dataset.awaiting === "still" || isPainted(front);
  }

  /**
   * Shows the box the copy landed on and takes the copy away in one step once it shows, so two
   * renderings of the box never show together and the box is never blank.
   */
  #handOver(flight: Flight): void {
    if (flight.isEnding) {
      return;
    }
    flight.isEnding = true;
    flight.slot.setAttribute(TRAVEL_LANDED_ATTRIBUTE, "");
    this.#release(flight);
    // The 3D wall draws the entry's box again on its next frame, so the copy stays over it for
    // that frame and the one it shows in, then goes in one step.
    afterFrame(() => afterFrame(() => this.#remove(flight)));
  }

  /**
   * Fades a copy that waited in vain, over a stage that shows no box; the entry's box shows again
   * only once it has gone, so the box never shows twice.
   */
  #giveUp(flight: Flight): void {
    if (flight.isEnding) {
      return;
    }
    flight.isEnding = true;
    flight.listeners.abort();
    flight.observer?.disconnect();
    const fade = tokenMs("--ds-duration-fast");
    const finish = () => {
      // A flight cancelled meanwhile has released its marks, which a newer one may hold now.
      if (this.#flight !== flight) {
        return;
      }
      this.#release(flight);
      this.#remove(flight);
    };
    if (fade === 0) {
      finish();
      return;
    }
    flight.fading = flight.copy.animate([{ opacity: 1 }, { opacity: 0 }], {
      duration: fade,
      fill: "forwards",
    });
    flight.fading.addEventListener("finish", finish, { once: true });
  }

  #remove(flight: Flight): void {
    removeCopy(flight.copy);
    flight.slot.removeAttribute(TRAVEL_LANDED_ATTRIBUTE);
    if (this.#flight === flight) {
      this.#flight = null;
    }
  }

  /** Shows every box the flight hid and stops every listener and timer it holds. */
  #release(flight: Flight): void {
    flight.listeners.abort();
    flight.observer?.disconnect();
    window.clearTimeout(flight.waitTimer);
    flight.slot.removeAttribute(TRAVEL_ORIGIN_ATTRIBUTE);
    this.#wall?.setHidden({ element: flight.slot, hidden: false });
    document.documentElement.removeAttribute(TRAVELLING_ATTRIBUTE);
  }
}
