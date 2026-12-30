import {
  createContext,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type RefObject,
  use,
  useEffect,
  useRef,
  useSyncExternalStore,
} from "react";
import { flushSync } from "react-dom";
import { translateYOf } from "@/components/BoxTravel/BoxTravel.data";
import { isKeyboardClick } from "@/lib/display/keyboard-click";
import {
  BOX_DRAWING_ATTRIBUTE,
  PANE_ATTRIBUTE,
  SHEET_QUERY,
  SHEET_TAP_SLOP_PX,
  WALL_DRAWING_ATTRIBUTE,
} from "./GameSheet.constants";
import {
  draggedSheetPx,
  durationMs,
  releaseVelocity,
  settleTransition,
  sheetHeightPx,
  sheetHeightText,
  sheetIndexAfterKey,
  sheetIndexAfterTap,
  sheetOffsetPx,
  sheetSettleOf,
  sheetShownPx,
} from "./GameSheet.data";
import type {
  CloseGameButtonProps,
  RoutedState,
  SheetDrag,
  SheetIndex,
} from "./GameSheet.types";
import { SheetStore } from "./SheetStore";

/** The tab's sheet height for the visit. A test provides a fresh one. */
export const SheetStoreContext = createContext(new SheetStore());

/** The attribute the sheet carries while the handle drags it, which turns its transition off. */
export const DRAGGING_ATTRIBUTE = "data-dragging";

/**
 * The attribute the sheet carries while it slides out, naming the path it is closing, which puts
 * it on its exit duration.
 */
export const CLOSING_ATTRIBUTE = "data-sheet-closing";

/** The sheet's height for the visit, the middle one on the server and on a first open. */
export function useSheetIndex(): SheetIndex {
  const store = use(SheetStoreContext);

  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    SheetStore.getServerSnapshot
  );
}

/** Whether the window is narrow enough that the open game is a sheet over the collection. */
export function isSheetScreen(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia(SHEET_QUERY).matches
  );
}

/**
 * Whether a game's box sits on a sheet over a collection whose 3D wall draws beside it, so the
 * box's frame times are shared with the wall's and say nothing of the box alone.
 */
export function isWallDrawingBesideSheet(): boolean {
  return (
    isSheetScreen() &&
    document.querySelector(`[${WALL_DRAWING_ATTRIBUTE}]`) !== null
  );
}

/**
 * Whether the collection's wall lies under a sheet whose game's 3D box draws over it, so the
 * wall's frame times are shared with the box's.
 */
export function isBoxDrawingOnSheet(): boolean {
  return (
    isSheetScreen() &&
    document.querySelector(
      `[${PANE_ATTRIBUTE}][data-open] [${BOX_DRAWING_ATTRIBUTE}]`
    ) !== null
  );
}

/** Whether a probe this visit found the device slow while the other renderer drew beside it. */
let isSlowBesideOtherThisVisit = false;

/** Whether the wall and a sheet's box have drawn in 3D at the same time this visit. */
let haveRenderersOverlapped = false;

/**
 * Notes that one renderer's 3D scene mounted on a sheet screen while the other drew, so a probe
 * whose partner started after it and left before its verdict still counts as shared.
 */
export function noteRenderersOverlap(): void {
  haveRenderersOverlapped = true;
}

/**
 * Whether a probe's slow verdict was taken in frames it shared with the other renderer: the
 * other draws now, drew when this probe started, the two have drawn at the same time this visit,
 * or the other's own probe already found the device slow beside this one this visit, and then
 * most of this probe's frames were shared too.
 * A shared verdict is kept for the visit only, and once one is, every later one this visit is.
 */
export function isSharedSlowVerdict({
  isOtherDrawing,
  wasOtherDrawingAtStart,
}: {
  isOtherDrawing: boolean;
  wasOtherDrawingAtStart: boolean;
}): boolean {
  if (
    isOtherDrawing ||
    wasOtherDrawingAtStart ||
    haveRenderersOverlapped ||
    isSlowBesideOtherThisVisit
  ) {
    isSlowBesideOtherThisVisit = true;
    return true;
  }

  return false;
}

/** Forgets a shared slow verdict, for a test that starts each case as a fresh visit. */
export function forgetSharedSlowVerdicts(): void {
  isSlowBesideOtherThisVisit = false;
  haveRenderersOverlapped = false;
}

/** Moves focus to the title of the game `pane` shows, without scrolling. */
export function focusPaneTitle(pane: HTMLElement | null): void {
  pane?.querySelector<HTMLElement>("h1[tabindex]")?.focus({
    preventScroll: true,
  });
}

/**
 * Whether a sheet left the page in the commit now running, so a sheet that opens in it takes the
 * place of another, as when another game opens from the column or the pane: true from a sheet's
 * leaving until the commit's microtasks run.
 */
let isSheetHandedOver = false;

/** How far, in milliseconds, the slide in of the sheet that just left had run, or null. */
let handedOverSlideMs: number | null = null;

/** Each sheet's slide in, for a sheet taking its place mid-slide to carry it on. */
const slidesIn = new WeakMap<HTMLElement, Animation>();

/**
 * How far into its slide a sheet opening now starts, in milliseconds: where its own running
 * slide is, else where the sheet it takes the place of was, else 0; null where it swaps in place.
 */
function carriedSlideMs({ ownMs }: { ownMs: number | null }): number | null {
  if (ownMs !== null) {
    return ownMs;
  }
  if (isSheetHandedOver) {
    return handedOverSlideMs;
  }

  return 0;
}

/**
 * The slide in still running on `sheet`, settling once it ends or something stops it, or null
 * where none is running.
 */
export function sheetSlideOf(sheet: HTMLElement): Promise<unknown> | null {
  const slide = slidesIn.get(sheet);
  if (slide === undefined || slide.playState !== "running") {
    return null;
  }

  // A cancelled animation rejects its promise, which is an end like any other here.
  return slide.finished.catch(() => undefined);
}

/** How far `sheet`'s slide in has run, in milliseconds, or null where none is running. */
function runningSlideMs(sheet: HTMLElement): number | null {
  const slide = slidesIn.get(sheet);
  if (slide === undefined || slide.playState !== "running") {
    return null;
  }
  const time = slide.currentTime;

  return typeof time === "number" ? time : null;
}

/**
 * Marks `sheet` as leaving the page, for a sheet opening in the same commit to take its place,
 * and keeps how far its slide in had run, as when the game's page takes over from its skeleton.
 */
export function handOverSheet(sheet: HTMLElement): void {
  isSheetHandedOver = true;
  handedOverSlideMs = runningSlideMs(sheet);
  queueMicrotask(() => {
    isSheetHandedOver = false;
    handedOverSlideMs = null;
  });
}

/**
 * Slides a sheet that opens up from the window's foot to its height, on `--ds-duration-sheet`.
 * One that takes the place of a sheet that just left swaps with it in place, or carries its slide
 * on from where it was, where it was still sliding in. A second call while its own slide runs, as
 * an effect run twice, takes that slide over from where it is. It ends at the sheet's resting
 * height (`--sheet-shown`), never at a transform a running slide holds. Nothing moves under
 * reduced motion, where the token is 0.
 */
export function slideSheetIn(sheet: HTMLElement): void {
  const ownMs = runningSlideMs(sheet);
  slidesIn.get(sheet)?.cancel();
  slidesIn.delete(sheet);
  const carriedMs = carriedSlideMs({ ownMs });
  if (carriedMs === null || typeof sheet.animate !== "function") {
    return;
  }
  const style = getComputedStyle(sheet);
  const duration = durationMs(style.getPropertyValue("--ds-duration-sheet"));
  if (duration === 0) {
    return;
  }
  const shown = style.getPropertyValue("--sheet-shown").trim();
  // A pane laid out beside the collection holds no sheet height, and slides nothing.
  if (shown === "") {
    return;
  }
  const slide = sheet.animate(
    [
      { transform: "translateY(100%)" },
      { transform: `translateY(calc(100dvh - ${shown}))` },
    ],
    { duration, easing: style.getPropertyValue("--ds-ease").trim() }
  );
  if (carriedMs > 0) {
    carryOn({ slide, carriedMs });
  }
  slidesIn.set(sheet, slide);
}

/**
 * Puts a new `slide` `carriedMs` into its run on the page's timeline, as the slide it carries on
 * stood: a start time keeps it running from its first frame, where a current time set before the
 * slide has started would hold it still until it does.
 */
function carryOn({
  slide,
  carriedMs,
}: {
  slide: Animation;
  carriedMs: number;
}): void {
  const now = document.timeline?.currentTime;
  if (typeof now === "number") {
    slide.startTime = now - carriedMs;
    return;
  }
  slide.currentTime = carriedMs;
}

/**
 * Stops a slide in still running on `sheet` where it is, its transform kept inline, so a slide
 * out that follows starts from where the sheet stands.
 */
function stopSlideIn(sheet: HTMLElement): void {
  const slide = slidesIn.get(sheet);
  slidesIn.delete(sheet);
  if (slide === undefined || slide.playState !== "running") {
    return;
  }
  slide.commitStyles();
  slide.cancel();
}

/**
 * Shows a closing or just-closed sheet again, wherever its close has got to: one still sliding
 * out slides back up from where it is on its transition, and one the close already took off the
 * page slides in from the window's foot. With `isInstant`, for a key, either stands there at once.
 * The close's own end is dropped.
 */
export function reopenSheet({
  sheet,
  isInstant = false,
}: {
  sheet: HTMLElement;
  isInstant?: boolean;
}): void {
  const isSliding = sheet.hasAttribute(CLOSING_ATTRIBUTE);
  // The close's own end is dropped, so it cannot lift a later close's sheet mid-slide.
  const close = sheetSlides.get(sheet);
  if (close !== undefined) {
    window.clearTimeout(close.timer);
    sheetSlides.delete(sheet);
  }
  function standBack() {
    sheet.removeAttribute(CLOSING_ATTRIBUTE);
    sheet.style.removeProperty("transform");
  }
  if (isInstant) {
    moveSheetOn({ sheet, transition: "none", move: standBack });
    return;
  }
  standBack();
  if (!isSliding) {
    slideSheetIn(sheet);
  }
}

/**
 * Slides a sheet out through the window's foot on `--ds-duration-sheet-exit` from where it
 * stands, or at once with `isInstant`, for a key, then runs `done`, whatever happened meanwhile:
 * for the skeleton's sheet of a game cancelled on its way, which has no address of its own to close.
 */
export function slideSheetAway({
  sheet,
  done,
  isInstant = false,
}: {
  sheet: HTMLElement;
  done: () => void;
  isInstant?: boolean;
}): void {
  stopSlideIn(sheet);
  const wait = durationMs(
    getComputedStyle(sheet).getPropertyValue("--ds-duration-sheet-exit")
  );
  if (wait === 0 || isInstant) {
    done();
    return;
  }
  sheet.setAttribute(CLOSING_ATTRIBUTE, window.location.pathname);
  sheet.style.transform = "translateY(100%)";
  window.setTimeout(done, wait);
}

/**
 * Stops the sheet's slide or settle where it is, for a drag to take it from there. Says how far
 * down its box stands, in pixels, or null for a sheet that was not moving. The place is read before
 * anything is touched, and written with the sheet's transition off, or a settle would start anew
 * toward the place just written and read as standing where it was bound for.
 */
function stopSheetSlide(sheet: HTMLElement | null): number | null {
  if (sheet === null || typeof sheet.getAnimations !== "function") {
    return null;
  }
  const animations = sheet.getAnimations();
  if (animations.length === 0) {
    return null;
  }
  const { transform } = getComputedStyle(sheet);
  sheet.setAttribute(DRAGGING_ATTRIBUTE, "");
  sheet.style.transform = transform;
  for (const animation of animations) {
    animation.cancel();
  }

  return translateYOf(transform);
}

/** How many navigations the tab has made, so a close queued before one does not undo it. */
let navigationCount = 0;

/**
 * Notes a navigation the visitor started: a link the router follows, Back or Forward, or a rail
 * change the router writes with a game open.
 */
export function noteNavigation(): void {
  navigationCount += 1;
  routedState = null;
}

/** The collection's state the router was last given, until a later navigation takes its place. */
let routedState: RoutedState | null = null;

/** Notes the state the latest navigation carries, which the router lands a moment later. */
export function noteRoutedState(state: RoutedState | null): void {
  routedState = state;
}

/**
 * Whether the latest navigation carries another state, or another path where it named one, than
 * the window's address, so the address changes once the router lands it.
 */
export function isAnotherStateOnItsWay(): boolean {
  if (routedState === null) {
    return false;
  }
  const { pathname, search } = window.location;

  return (
    routedState.search !== search ||
    (routedState.pathname !== null && routedState.pathname !== pathname)
  );
}

/** How many navigations the tab has noted so far, for a close to tell later ones from its own. */
export function navigationsNoted(): number {
  return navigationCount;
}

/** The slide out each sheet has under way: its timer and the navigations noted as it began. */
const sheetSlides = new WeakMap<
  HTMLElement,
  { timer: number; navigationAtStart: number }
>();

/**
 * Slides the sheet out through the window's foot on `--ds-duration-sheet-exit` from where it
 * stands, a sheet still sliding in included, then runs `close`: at once under reduced motion,
 * where the token is 0, and with `isInstant`, for a key. A second close while the slide
 * runs is ignored, unless a navigation came since the slide began, as the closing game's own
 * entry clicked meanwhile: that close takes the slide over, from where it is. Once it ends the
 * sheet closes only if the address still names the game it was closing and no navigation came
 * since its close began, so a game opened meanwhile, the same one clicked again or Back stays as
 * it is; a sheet still showing its game slides back.
 */
export function slideSheetOut({
  sheet,
  close,
  isInstant = false,
}: {
  sheet: HTMLElement;
  close: () => void;
  isInstant?: boolean;
}): void {
  const slide = sheetSlides.get(sheet);
  if (sheet.hasAttribute(CLOSING_ATTRIBUTE)) {
    if (slide === undefined || slide.navigationAtStart === navigationCount) {
      return;
    }
    window.clearTimeout(slide.timer);
  }
  sheet.removeAttribute(DRAGGING_ATTRIBUTE);
  // A sheet still sliding in slides out from where it is.
  stopSlideIn(sheet);
  const wait = durationMs(
    getComputedStyle(sheet).getPropertyValue("--ds-duration-sheet-exit")
  );
  if (wait === 0 || isInstant) {
    close();
    return;
  }
  const closingPath = window.location.pathname;
  const navigationAtStart = navigationCount;
  sheet.setAttribute(CLOSING_ATTRIBUTE, closingPath);
  sheet.style.transform = "translateY(100%)";
  const timer = window.setTimeout(() => {
    sheetSlides.delete(sheet);
    sheet.removeAttribute(CLOSING_ATTRIBUTE);
    if (
      window.location.pathname === closingPath &&
      navigationCount === navigationAtStart
    ) {
      close();
      return;
    }
    // A navigation since the slide began wins: a sheet still showing its game slides back.
    sheet.style.removeProperty("transform");
  }, wait);
  sheetSlides.set(sheet, { timer, navigationAtStart });
}

/**
 * Runs `move`, which gives the sheet its next place, on `transition` in place of the sheet's own.
 * The page is laid out before the sheet's own comes back, by when this one runs, and a transition
 * under way keeps the time and curve it started with.
 */
function moveSheetOn({
  sheet,
  transition,
  move,
}: {
  sheet: HTMLElement;
  transition: string;
  move: () => void;
}): void {
  sheet.style.transition = transition;
  move();
  sheet.getBoundingClientRect();
  sheet.style.removeProperty("transition");
}

/** The time a released sheet settles in, a token of the sheet's own, in milliseconds. */
function settleMsOf({
  sheet,
  token,
}: {
  sheet: HTMLElement;
  token: "--ds-duration-sheet" | "--ds-duration-sheet-exit";
}): number {
  return durationMs(getComputedStyle(sheet).getPropertyValue(token));
}

/**
 * The sheet's handle. A drag that starts on it moves the sheet with the pointer it captured,
 * written straight to the sheet's transform with its transition off, so nothing renders per move;
 * on release the sheet settles at the nearest height, a flick carries it one height on, and a
 * pull past the lowest closes it, sliding out first; it leaves the pointer at the pointer's speed.
 * A tap or Enter or Space steps it up and from the top back to the lowest; Up and Down step it, and
 * a key's step shows at once. Focus on the handle moves to the game's title
 * when the window widens past the sheet's width, where the handle no longer shows.
 */
export function useSheetHandle({
  sheetRef,
  onClose,
}: {
  sheetRef: RefObject<HTMLElement | null>;
  /** Closes the game, back to the collection, sliding the sheet out (`closePane`). */
  onClose: () => void;
}) {
  const store = use(SheetStoreContext);
  const index = useSheetIndex();
  const handleRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<SheetDrag | null>(null);
  // A drag's release may be followed by a click on the handle, however late, which must not also
  // step the sheet; a touch drag may be followed by none, so the mark lasts only until the next
  // press or key on the handle, which starts the visitor's own activation.
  const isClickSpentRef = useRef(false);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") {
      return;
    }
    const query = window.matchMedia(SHEET_QUERY);
    function handleChange() {
      if (!query.matches && handleRef.current === document.activeElement) {
        focusPaneTitle(sheetRef.current);
      }
    }

    query.addEventListener("change", handleChange);
    return () => {
      query.removeEventListener("change", handleChange);
    };
  }, [sheetRef]);

  function clearSpentClick() {
    isClickSpentRef.current = false;
  }

  function spendClick() {
    isClickSpentRef.current = true;
  }

  function releaseDrag(sheet: HTMLElement | null) {
    dragRef.current = null;
    sheet?.removeAttribute(DRAGGING_ATTRIBUTE);
    sheet?.style.removeProperty("transform");
  }

  function handlePointerDown(event: PointerEvent<HTMLButtonElement>) {
    // A sheet sliding out has been closed, so a press cannot lift it again.
    if (
      !event.isPrimary ||
      event.button !== 0 ||
      dragRef.current !== null ||
      isClosing()
    ) {
      return;
    }
    // No text selection and no scroll start under the pointer while it drags.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const viewportPx = window.innerHeight;
    const stoppedPx = stopSheetSlide(sheetRef.current);
    clearSpentClick();
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startShownPx:
        stoppedPx === null
          ? sheetHeightPx({ index, viewportPx })
          : sheetShownPx({ offsetPx: stoppedPx, viewportPx }),
      viewportPx,
      samples: [{ y: event.clientY, time: event.timeStamp }],
      hasMoved: false,
    };
  }

  function handlePointerMove(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    const sheet = sheetRef.current;
    if (drag === null || drag.pointerId !== event.pointerId || sheet === null) {
      return;
    }
    const dragPx = event.clientY - drag.startY;
    drag.samples.push({ y: event.clientY, time: event.timeStamp });
    if (!drag.hasMoved && Math.abs(dragPx) <= SHEET_TAP_SLOP_PX) {
      return;
    }
    drag.hasMoved = true;
    sheet.setAttribute(DRAGGING_ATTRIBUTE, "");
    const shownPx = draggedSheetPx({
      startShownPx: drag.startShownPx,
      dragPx,
      viewportPx: drag.viewportPx,
    });
    sheet.style.transform = `translateY(${sheetOffsetPx({ shownPx, viewportPx: drag.viewportPx })}px)`;
  }

  function handlePointerUp(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    const sheet = sheetRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) {
      return;
    }
    // A tap leaves the sheet to its transition, from wherever the press stopped its slide.
    if (!drag.hasMoved) {
      releaseDrag(sheet);
      return;
    }
    spendClick();
    drag.samples.push({ y: event.clientY, time: event.timeStamp });
    const { startShownPx, viewportPx } = drag;
    const shownPx = draggedSheetPx({
      startShownPx,
      dragPx: event.clientY - drag.startY,
      viewportPx,
    });
    const velocity = releaseVelocity(drag.samples);
    const settle = sheetSettleOf({
      startShownPx,
      shownPx,
      velocity,
      viewportPx,
    });
    if (sheet === null) {
      releaseDrag(sheet);
      return;
    }
    if (settle.kind === "close") {
      dragRef.current = null;
      settleSheet({
        sheet,
        transition: settleTransition({
          towardPxPerMs: velocity,
          distancePx: shownPx,
          settleMs: settleMsOf({ sheet, token: "--ds-duration-sheet-exit" }),
        }),
        move: onClose,
      });
      return;
    }
    const { index: settledIndex } = settle;
    const risePx = sheetHeightPx({ index: settledIndex, viewportPx }) - shownPx;
    settleSheet({
      sheet,
      transition: settleTransition({
        towardPxPerMs: risePx > 0 ? -velocity : velocity,
        distancePx: Math.abs(risePx),
        settleMs: settleMsOf({ sheet, token: "--ds-duration-sheet" }),
      }),
      move: () => {
        releaseDrag(sheet);
        flushSync(() => store.set(settledIndex));
      },
    });
  }

  /** Lets a released sheet go where `move` puts it, on `transition` or on its own for null. */
  function settleSheet({
    sheet,
    transition,
    move,
  }: {
    sheet: HTMLElement;
    transition: string | null;
    move: () => void;
  }) {
    if (transition === null) {
      move();
      return;
    }
    moveSheetOn({ sheet, transition, move });
  }

  /** Steps the sheet to a height for a key, at once. */
  function stepAtOnce(next: SheetIndex) {
    const sheet = sheetRef.current;
    if (sheet === null) {
      store.set(next);
      return;
    }
    // A slide in still running would hold the sheet on its way to the height it leaves.
    slidesIn.get(sheet)?.cancel();
    slidesIn.delete(sheet);
    moveSheetOn({
      sheet,
      transition: "none",
      move: () => flushSync(() => store.set(next)),
    });
  }

  function handlePointerCancel(event: PointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) {
      return;
    }
    releaseDrag(sheetRef.current);
  }

  /** Whether the sheet is sliding out, closed already, so nothing moves it again. */
  function isClosing(): boolean {
    return sheetRef.current?.hasAttribute(CLOSING_ATTRIBUTE) === true;
  }

  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (isClosing()) {
      return;
    }
    if (isClickSpentRef.current) {
      clearSpentClick();
      return;
    }
    const next = sheetIndexAfterTap(index);
    if (isKeyboardClick(event)) {
      stepAtOnce(next);
      return;
    }
    store.set(next);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    // Enter or Space activates the handle as the visitor's own, never a drag's spent click.
    clearSpentClick();
    if (isClosing()) {
      return;
    }
    const next = sheetIndexAfterKey({ key: event.key, index });
    if (next === null) {
      return;
    }
    event.preventDefault();
    stepAtOnce(next);
  }

  return {
    handleRef,
    index,
    heightText: sheetHeightText(index),
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
    handlePointerCancel,
    handleClick,
    handleKeyDown,
  };
}

/** The X that closes the open game: a pointer's press lets the sheet slide out, a key does not. */
export function useCloseGameButton({ onClose }: CloseGameButtonProps) {
  function handleClick(event: { detail: number }) {
    onClose({ isInstant: isKeyboardClick(event) });
  }

  return { handleClick };
}
