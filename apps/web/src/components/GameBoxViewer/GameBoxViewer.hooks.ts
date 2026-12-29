import {
  createContext,
  type RefObject,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { useRouter } from "next/navigation";
import type {
  GameBoxFailure,
  GameBoxLoadResult,
  GameBoxOptions,
  GameBoxStepper,
  PackageShape,
  ViewKey,
} from "@meeplewall/renderer/types";
import {
  COPY_GONE_ATTRIBUTE,
  COPY_SHOWN_ATTRIBUTE,
} from "@/components/BoxTravel/BoxTravel.constants";
import { BoxTravelContext } from "@/components/BoxTravel/BoxTravel.hooks";
import type { CarriedBox } from "@/components/BoxTravel/BoxTravel.types";
import { PANE_ATTRIBUTE } from "@/components/GameSheet/GameSheet.constants";
import {
  CLOSING_ATTRIBUTE,
  focusPaneTitle,
  isSharedSlowVerdict,
  isWallDrawingBesideSheet,
  noteRenderersOverlap,
  sheetSlideOf,
} from "@/components/GameSheet/GameSheet.hooks";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import { readForcedColors, useForcedColors } from "@/lib/display/forced-colors";
import { logError } from "@/lib/errors/logger.client";
import type { BoxFront } from "@/lib/game/game-view";
import { coverStatusSchema } from "@/lib/live/cover-status";
import { useCoversWait } from "@/lib/live/covers-wait";
import { useLiveUpdates } from "@/lib/live/live-updates.client";
import { routes } from "@/lib/navigation/route-params";
import { BoxViewStore, UNCHECKED_SNAPSHOT } from "./BoxViewStore";
import { TAB_DEVICE_VERDICT } from "./DeviceVerdict";
import { GameBoxLoader } from "./GameBoxLoader";
import {
  BOX_KEYS_DESCRIPTION,
  BOX_SCENE_TOKEN,
  COVER_POLL_INTERVAL_MS,
  COVER_WAIT_MS,
  DARK_SCHEME_QUERY,
  LOADING_LINE_DELAY_MS,
  TITLE_CARD_FONT_TOKEN,
} from "./GameBoxViewer.constants";
import {
  boxInputFor,
  boxLine,
  cardTokensFor,
  displayedFront,
  flatImageOf,
  resolveBoxView,
  switchLabel,
  viewWithFailure,
} from "./GameBoxViewer.data";
import type {
  AwaitingLook,
  BoxFailure,
  BoxViewSnapshot,
  BoxViewState,
  DisplayedFront,
  FlatImage,
  LoadLine,
  SceneStyle,
  SceneStyleOptions,
  UseFlatImageOptions,
  UseGameBoxViewerOptions,
} from "./GameBoxViewer.types";

/**
 * The tab's box view store. A test provides a fresh one; the page uses this shared one, so a
 * device checked once and a context lost once hold for the rest of the visit.
 */
export const BoxViewStoreContext = createContext(
  new BoxViewStore({
    storage: BoxViewStore.browserStorage,
    inspectDevice: TAB_DEVICE_VERDICT.read,
  })
);

/**
 * The tab's loader of the 3D box's component. A test provides one that starts loaded, or one
 * whose import fails; the page uses this shared one, so the chunks load once per visit.
 */
export const GameBoxLoaderContext = createContext(
  new GameBoxLoader({
    importGameBox: () =>
      import("@meeplewall/renderer/GameBox").then(
        (renderer) => renderer.GameBox
      ),
  })
);

function readUncheckedSnapshot(): BoxViewSnapshot {
  return UNCHECKED_SNAPSHOT;
}

function subscribeToScheme(onChange: () => void): () => void {
  const query = window.matchMedia(DARK_SCHEME_QUERY);

  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** A token's value with its whitespace collapsed, since a font stack may span lines. */
function readToken(style: CSSStyleDeclaration, token: string): string {
  return style.getPropertyValue(token).replaceAll(/\s+/g, " ").trim();
}

function readNothingOnServer(): null {
  return null;
}

/**
 * Changes whenever the 3D box's front needs a texture other than the one it has. A pouch draws its
 * cutout as the front whatever the displayed front is, so its key is the cutout alone: a new
 * displayed front loads nothing new and brings no load report to reveal the box again.
 */
function frontKeyOf({
  front,
  shape,
}: {
  front: DisplayedFront;
  shape: PackageShape;
}): string {
  if (shape.kind === "pouch") {
    return `pouch:${shape.cutout}`;
  }
  if (front.kind === "cover") {
    return `cover:${front.url}`;
  }

  return front.kind;
}

function focusIsLost(): boolean {
  return (
    document.activeElement === null || document.activeElement === document.body
  );
}

/**
 * The colour the 3D box's scene clears to (`--ds-box-scene`), the title card's colour, text
 * colour and font, as the root's computed style resolves them in the current scheme, read again
 * whenever the system switches between light and dark. The renderer takes colour
 * strings, not CSS variables, so this is how the canvas matches the page. Null on the server, and
 * while any of them is unset. `onSchemeChange` runs in the same listener, before React is told:
 * the browser runs the microtasks after each listener, so React re-renders for the change before
 * a listener of the caller's own would run.
 */
export function useSceneStyle({
  cardTokens,
  onSchemeChange,
}: SceneStyleOptions): SceneStyle | null {
  // Kept the same across renders, so the store is not unsubscribed and subscribed again each time.
  const subscribe = useCallback(
    (onStoreChange: () => void) =>
      subscribeToScheme(() => {
        onSchemeChange?.();
        onStoreChange();
      }),
    [onSchemeChange]
  );

  function readStyle(): string | null {
    const style = getComputedStyle(document.documentElement);
    const values = [
      readToken(style, BOX_SCENE_TOKEN),
      readToken(style, cardTokens.background),
      readToken(style, cardTokens.ink),
      readToken(style, TITLE_CARD_FONT_TOKEN),
    ];

    return values.includes("") ? null : values.join("\n");
  }

  const snapshot = useSyncExternalStore(
    subscribe,
    readStyle,
    readNothingOnServer
  );
  if (snapshot === null) {
    return null;
  }

  const [background = "", cardBackground = "", ink = "", font = ""] =
    snapshot.split("\n");
  return { background, card: { background: cardBackground, ink }, font };
}

function tabIsVisible(): boolean {
  return document.visibilityState === "visible";
}

/**
 * While the front waits for a cover the image processor has not stored yet, follows the cover's
 * stream and re-renders the route once it says the cover is there, so the cover replaces the
 * placeholder. While no stream delivers it re-renders the route every 10 seconds instead, for the
 * 2 minutes the placeholder shows. The stream goes on behind the title card for 10 minutes in
 * all, and again when the tab shows, so a cover made late still arrives. The worker stores a cover a moment before it has the page's
 * cached copy dropped, so a page still waiting 10 seconds after the stream's word checks once
 * more. A check due while the tab is hidden is skipped, since each refresh reads the database again for a page nobody sees, and the tab coming back into view
 * runs one check at once if any was skipped, even when the 2 minutes ran out while it was hidden.
 * A check due while the last refresh is still rendering is skipped too, so refreshes never
 * overlap and abort each other. Returns whether the wait has ended without one.
 * `router.refresh()` is not a fetch of our own, so the fallback is a plain timer rather than a query.
 * A cover the image processor gave up on is not waited for: the title card shows at once. A job
 * still running after the 2 minutes leaves the title card until its cover arrives. A pouch never
 * waits: it prints its cutout and never the cover, and the colour sampled from the cover shows on
 * it only while no cutout is drawn, when the box is hidden or flat.
 */
export function useCoverWait({
  bggId,
  front,
  shape,
}: {
  bggId: number;
  front: BoxFront;
  shape: PackageShape;
}): boolean {
  const router = useRouter();
  const [waitEnded, setWaitEnded] = useState(false);
  const [hasStreamEnded, setHasStreamEnded] = useState(false);
  // A check the hidden tab skipped, or still due when the wait ended. It runs once the tab shows,
  // or once a refresh still running then has rendered.
  const [checkOwed, setCheckOwed] = useState(false);
  const [isStored, setIsStored] = useState(false);
  // The refresh runs in a transition, which stays pending until the refreshed route has rendered.
  const [refreshing, startRefresh] = useTransition();
  // Read by the poll's timer, which runs outside a render.
  const refreshingRef = useRef(false);
  const isConnectedRef = useRef(false);
  const pending = front.kind === "pending" && shape.kind !== "pouch";
  const waiting = pending && !waitEnded;
  const owesCheck = pending && checkOwed;

  const isConnected = useLiveUpdates({
    url: routes.coverEvents(bggId),
    isOpen: pending && !hasStreamEnded,
    onStatus: (status) => {
      if (!coverStatusSchema.parse(status).pending) {
        setIsStored(true);
        setCheckOwed(true);
      }
    },
  });

  useCoversWait({
    coversPending: pending ? 1 : 0,
    onGiveUp: () => setHasStreamEnded(true),
    onStartOver: () => setHasStreamEnded(false),
  });

  useEffect(() => {
    if (!(pending && isStored)) {
      return;
    }
    const recheck = setTimeout(
      () => setCheckOwed(true),
      COVER_POLL_INTERVAL_MS
    );

    return () => clearTimeout(recheck);
  }, [pending, isStored]);

  useEffect(() => {
    refreshingRef.current = refreshing;
    isConnectedRef.current = isConnected;
  }, [refreshing, isConnected]);

  useEffect(() => {
    if (!waiting) {
      return;
    }

    const poll = setInterval(() => {
      if (!tabIsVisible()) {
        setCheckOwed(true);
        return;
      }
      if (!(refreshingRef.current || isConnectedRef.current)) {
        startRefresh(() => router.refresh());
      }
    }, COVER_POLL_INTERVAL_MS);
    const stop = setTimeout(() => {
      clearInterval(poll);
      // The last check may still have been due, so a tab hidden now checks once it shows.
      if (!tabIsVisible()) {
        setCheckOwed(true);
      }
      setWaitEnded(true);
    }, COVER_WAIT_MS);
    return () => {
      clearInterval(poll);
      clearTimeout(stop);
    };
  }, [waiting, router]);

  useEffect(() => {
    if (!owesCheck || refreshing) {
      return;
    }

    function checkIfVisible() {
      if (!tabIsVisible()) {
        return;
      }
      setCheckOwed(false);
      startRefresh(() => router.refresh());
    }

    checkIfVisible();
    document.addEventListener("visibilitychange", checkIfVisible);
    return () =>
      document.removeEventListener("visibilitychange", checkIfVisible);
  }, [owesCheck, refreshing, router]);

  return waitEnded;
}

/**
 * The flat front's image, or null for the title card. An image that fails to load, such as a
 * cover a blocker refused, is null too, so the title card stands in its place instead of the
 * browser's broken image; an image with another source is tried again. One that failed before
 * the page hydrated fired no handler React could hear, so the image is checked once it mounts.
 */
export function useFlatImage({ front, name }: UseFlatImageOptions): FlatImage {
  const image = flatImageOf({ front, name });
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const src = image === null ? null : image.src;

  useEffect(() => {
    const element = imageRef.current;
    if (element?.complete && element.naturalWidth === 0) {
      setFailedSrc(src);
    }
  }, [src]);

  function handleError() {
    setFailedSrc(src);
  }

  return {
    image: image !== null && image.src === failedSrc ? null : image,
    imageRef,
    handleError,
  };
}

/**
 * Whether the box's stage has come to rest, so work that would hold up a frame can start: once
 * the sheet around it has slid in and any copy of the box travelling to it has gone, or at once
 * where nothing moves. A sheet sliding out never rests, unless its close is undone. A pane the
 * router hides and shows again slides in again, so it waits again.
 */
function useRestedStage(stageRef: RefObject<HTMLElement | null>): boolean {
  const [isRested, setIsRested] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    let isDropped = false;
    const sheet =
      stageRef.current?.closest<HTMLElement>(`[${PANE_ATTRIBUTE}]`) ?? null;
    const markWatcher = new MutationObserver(settle);

    function settle() {
      markWatcher.disconnect();
      if (isDropped) {
        return;
      }
      const slide = sheet === null ? null : sheetSlideOf(sheet);
      if (slide !== null) {
        void slide.then(settle);
        return;
      }
      if (sheet?.hasAttribute(CLOSING_ATTRIBUTE)) {
        markWatcher.observe(sheet, { attributeFilter: [CLOSING_ATTRIBUTE] });
        return;
      }
      if (root.hasAttribute(COPY_SHOWN_ATTRIBUTE)) {
        markWatcher.observe(root, { attributeFilter: [COPY_SHOWN_ATTRIBUTE] });
        return;
      }
      setIsRested(true);
    }

    settle();
    return () => {
      isDropped = true;
      markWatcher.disconnect();
    };
  }, [stageRef]);
  useLayoutEffect(() => () => setIsRested(false), []);

  return isRested;
}

/** The view under forced colours, which offers and says nothing, as before the device check. */
const FORCED_FLAT_VIEW: BoxViewState = { kind: "checking" };

/**
 * Which view the box shows, from the tab's store, checking the device once after mount. A box
 * that can only be flat skips the check, which builds a throwaway WebGL context.
 */
export function useBoxView({ checkDevice }: { checkDevice: boolean }) {
  const store = use(BoxViewStoreContext);
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    readUncheckedSnapshot
  );

  useEffect(() => {
    if (checkDevice) {
      store.start();
    }
  }, [store, checkDevice]);

  return { store, state: resolveBoxView(snapshot) };
}

function subscribeToNothing(): () => void {
  return () => undefined;
}

function readInBrowser(): boolean {
  return true;
}

function readOnServer(): boolean {
  return false;
}

/**
 * Whether the box still waits to show in 3D for the first time, with nothing flat shown before it:
 * true from the first render of a game opened within the site, or shown again by the router, and
 * false for one the server rendered, whose flat front is on the screen already. `settle` ends it.
 */
function useFirstShow() {
  const isInBrowser = useSyncExternalStore(
    subscribeToNothing,
    readInBrowser,
    readOnServer
  );
  // The first render's answer: hydration gives the server's.
  const [isWaiting, setIsWaiting] = useState(isInBrowser);
  useLayoutEffect(() => () => setIsWaiting(true), []);

  return { isWaiting, settle: () => setIsWaiting(false) };
}

/** The box as the visitor left it in the collection, read before each first paint of the stage. */
function useCarriedBox(bggId: number): CarriedBox | null {
  const travel = use(BoxTravelContext);
  const [carried, setCarried] = useState<CarriedBox | null>(null);
  useLayoutEffect(() => {
    setCarried(travel.carriedTo(bggId));
  }, [travel, bggId]);

  return carried;
}

/**
 * The 3D box's component once it has loaded, and how far it has got. Loading starts the first
 * time the view is 3D, so three.js is fetched only once the device check has chosen it; a failed
 * load waits for the visitor to try 3D again.
 */
export function useGameBoxComponent({ wanted }: { wanted: boolean }) {
  const loader = use(GameBoxLoaderContext);
  const load = useSyncExternalStore(
    loader.subscribe,
    loader.getSnapshot,
    loader.getSnapshot
  );

  useEffect(() => {
    if (wanted && load.kind === "idle") {
      loader.load();
    }
  }, [wanted, load.kind, loader]);

  return { loader, load };
}

/** A turn button's click handler, which steps the 3D box as the button's key would. */
export function useTurnButton({
  action,
  onStep,
}: {
  action: ViewKey;
  onStep: (action: ViewKey) => void;
}): () => void {
  return () => onStep(action);
}

/** The turn buttons under `room`, in `TURN_BUTTONS`' order; none while they do not show. */
function turnButtonsOf(room: Element | null): HTMLButtonElement[] {
  return room === null ? [] : [...room.querySelectorAll("button")];
}

/**
 * The ref for the turn buttons' group, and a report through `onFocusDropped` when the group
 * leaves the page while one of its buttons has focus, with that button's place in it. It runs before the buttons are removed, so
 * focus can move to a control that stays instead of dropping to the page.
 */
export function useFocusDropReport(
  onFocusDropped: (index: number) => void
): RefObject<HTMLFieldSetElement | null> {
  const groupRef = useRef<HTMLFieldSetElement>(null);
  const onFocusDroppedRef = useRef(onFocusDropped);

  useLayoutEffect(() => {
    onFocusDroppedRef.current = onFocusDropped;
  });

  // A layout effect's cleanup on unmount runs before React removes the group's elements.
  useLayoutEffect(() => {
    const group = groupRef.current;
    return () => {
      const buttons: (Element | null)[] = turnButtonsOf(group);
      const index = buttons.indexOf(document.activeElement);
      if (index !== -1) {
        onFocusDroppedRef.current(index);
      }
    };
  }, []);

  return groupRef;
}

/**
 * Moves focus off the viewer's box, switch and turn buttons, which do not show under forced
 * colours, as those turn on. The stylesheet hides the buttons first, and a browser may take focus
 * off them, with no event while its window is not the one in use, before the page hears of the
 * colours. So the viewer keeps in mind that it had focus until the visitor moves it.
 */
function useFocusOffUnderForcedColors() {
  const viewerRef = useRef<HTMLDivElement>(null);
  const hadFocusRef = useRef(false);
  useEffect(() => {
    const viewer = viewerRef.current;
    const noteFocus = () => {
      hadFocusRef.current = true;
    };
    const noteBlur = () => {
      // As the window loses focus, the element in it stays the active one.
      const isKept = viewer?.contains(document.activeElement) === true;
      if (!isKept && !readForcedColors()) {
        hadFocusRef.current = false;
      }
    };
    viewer?.addEventListener("focusin", noteFocus);
    viewer?.addEventListener("focusout", noteBlur);
    return () => {
      viewer?.removeEventListener("focusin", noteFocus);
      viewer?.removeEventListener("focusout", noteBlur);
    };
  }, []);
  const moveFocusOff = useCallback(() => {
    const viewer = viewerRef.current;
    const focused = document.activeElement;
    const isFree = focused === null || focused === document.body;
    if (
      viewer !== null &&
      hadFocusRef.current &&
      (isFree || viewer.contains(focused))
    ) {
      moveFocusOffViewer(viewer);
    }
    hadFocusRef.current = false;
  }, []);

  return { viewerRef, moveFocusOff };
}

/**
 * Moves focus to the title of the game in the pane around the viewer, or to the page's `main` on
 * the game's own page, whose title takes no focus.
 */
function moveFocusOffViewer(viewer: HTMLElement): void {
  const pane = viewer.closest<HTMLElement>(`[${PANE_ATTRIBUTE}]`);
  if (pane !== null) {
    focusPaneTitle(pane);
    return;
  }
  document.getElementById(MAIN_CONTENT_ID)?.focus({ preventScroll: true });
}

/** What the square shows while the 3D box is awaited; a flat copy that travelled keeps the flat front. */
function awaitingLook({
  isWaiting,
  carried,
}: {
  isWaiting: boolean;
  carried: CarriedBox | null;
}): AwaitingLook {
  if (!isWaiting || carried?.isFlat === true) {
    return undefined;
  }

  return carried !== null && carried.picture !== null ? "still" : "spinner";
}

/**
 * Everything the viewer renders: the view, the front, the 3D box's component, input and options,
 * the line and switch under it, and their handlers. After the visitor presses "Try 3D", the line
 * says 3D is loading until the box shows, then that it is ready until the next switch press or a
 * fallback; 3D the check chose, or a box hidden again, says the same once it has taken
 * `LOADING_LINE_DELAY_MS` to show, and says nothing when it shows sooner. The switch stays focusable
 * meanwhile, and pressing it again goes back to flat. 3D whose code or front fails to load, whose
 * title card cannot be painted, or whose box the renderer cannot lay out, falls back to the flat
 * cover for this box, with a line saying so and the switch offering 3D again. The line is
 * announced only once the visitor has pressed the switch, or a fallback has moved focus to it, so
 * a verdict nobody asked for, such as a stored slow device's, is shown without being read out on
 * every page. A failure or a slow
 * verdict while the box or the switch has focus moves focus to the switch, which every fallback
 * from 3D leaves shown. A scheme change that remounts the focused box, or a new front that hides
 * it until its texture loads, moves focus back to the box once it shows, or to the switch if the
 * box fails instead, so focus never stays on the page. While the 3D box shows, buttons beside the
 * switch step it as its keys do; a button pressed keeps focus, and when the buttons go while one
 * has focus, focus moves to the switch, and back to that button if it is still there when they
 * show again. 3D the check chose shows no switch until its line says it is loading or the box
 * shows, so a fast load never flashes "Cancel 3D". The 3D box waits
 * for the stage to come to rest (`useRestedStage`), and so do the device check and the code on a
 * page the server rendered; a game opened within the site is checked at once, to know whether to
 * show the box's still, a spinner or the flat front meanwhile. Under forced colours the box stays flat
 * with no switch and no line, and nothing is checked or stored, since a drawn box keeps its own
 * colours; focus on any of them as forced colours turn on moves to the game's title or the page's
 * content (`useFocusOffUnderForcedColors`).
 */
export function useGameBoxViewer({
  bggId,
  box,
  name,
  year,
  cardShelf,
  focusClassName,
}: UseGameBoxViewerOptions) {
  const stageRef = useRef<HTMLDivElement>(null);
  const { viewerRef, moveFocusOff } = useFocusOffUnderForcedColors();
  const isForcedColors = useForcedColors({ onTurnOn: moveFocusOff });
  const isRested = useRestedStage(stageRef);
  // A box with no size is only ever shown flat, so it never checks the device or fetches three.js.
  const canDraw = box.size !== null && !isForcedColors && isRested;
  const firstShow = useFirstShow();
  const carried = useCarriedBox(bggId);
  // A box nothing flat was shown for is judged at once, so it knows what to show meanwhile.
  const canCheck =
    canDraw || (box.size !== null && !isForcedColors && firstShow.isWaiting);
  const { store, state } = useBoxView({ checkDevice: canCheck });
  // A box the 3D wall drew has three.js on the page already, so little is left to fetch or run.
  const { loader, load } = useGameBoxComponent({
    wanted:
      state.kind === "3d" &&
      (canDraw || (canCheck && carried !== null && carried.picture !== null)),
  });
  // This box's own failure in 3D, and how many times the visitor has tried again since.
  const [failure, setFailure] = useState<BoxFailure | null>(null);
  const [attempt, setAttempt] = useState(0);
  // What the line says about 3D on its way.
  const [loadLine, setLoadLine] = useState<LoadLine>("none");
  const [hasNoVerdict, setHasNoVerdict] = useState(false);
  // Whether the line speaks: once the visitor has pressed the switch, or a fallback has moved
  // focus to it, so the visitor hears why 3D went.
  const [isLineAnnounced, setIsLineAnnounced] = useState(false);
  const view = isForcedColors
    ? FORCED_FLAT_VIEW
    : viewWithFailure({ state, failure, load });
  const cardTokens = cardTokensFor(cardShelf);
  const boxRef = useRef<HTMLDivElement>(null);
  // The mount the box has now, for the scheme's listener, which runs outside a render.
  const currentMount = useRef<number | null>(null);
  // The mount the focused box had when the scheme last changed, or null when it did not have
  // focus. Only a newer mount takes focus back for it.
  const refocusBoxFrom = useRef<number | null>(null);

  // The old box still holds focus here, before React re-renders and remounts it. A refocus still
  // pending from an earlier change, whose box has not taken focus yet, carries over to the mount
  // this change brings, since the box now shown is about to be removed. It reads refs alone, so
  // it stays the same and the scheme's listener is added once.
  const recordSchemeFocus = useCallback(() => {
    if (
      refocusBoxFrom.current !== null ||
      boxRef.current?.contains(document.activeElement)
    ) {
      refocusBoxFrom.current = currentMount.current;
    }
  }, []);

  const scene = useSceneStyle({
    cardTokens,
    onSchemeChange: recordSchemeFocus,
  });
  const waitEnded = useCoverWait({
    bggId,
    front: box.front,
    shape: box.shape,
  });
  const front = displayedFront({
    front: box.front,
    shape: box.shape,
    waitEnded,
  });
  // The mount whose textures have loaded, so the box shows.
  const [loadedMount, setLoadedMount] = useState<number | null>(null);
  // The front shown now, for the load report, which runs with the options the box was mounted
  // with: the front can change under the same mount, as when the wait ends in the title card.
  const frontKind = useRef(front.kind);
  const frontKey = frontKeyOf({ front, shape: box.shape });
  const [loadedFrontKey, setLoadedFrontKey] = useState(frontKey);
  const switchRef = useRef<HTMLButtonElement>(null);
  const turnsRoomRef = useRef<HTMLDivElement>(null);
  // The turn button whose focus went to the switch as the box hid, by its place among them.
  const refocusTurn = useRef<number | null>(null);
  const stepperRef = useRef<GameBoxStepper>(null);
  const refocusAfterFallback = useRef(false);

  // A travelling copy hides the 3D box, which shows in one step once the copy has gone; it then
  // starts at rest, its front facing the visitor as the copy's did, and swings from there.
  useEffect(() => {
    const root = document.documentElement;
    const watcher = new MutationObserver(() => {
      if (root.hasAttribute(COPY_GONE_ATTRIBUTE)) {
        stepperRef.current?.restartSwing();
      }
    });
    watcher.observe(root, { attributeFilter: [COPY_GONE_ATTRIBUTE] });
    return () => watcher.disconnect();
  }, []);
  // Whether the box had focus when it was last hidden, kept until it shows again.
  const boxHadFocus = useRef(false);

  useEffect(() => {
    if (view.kind !== "2d" || !refocusAfterFallback.current) {
      return;
    }

    refocusAfterFallback.current = false;
    switchRef.current?.focus();
  }, [view.kind]);

  // A flat choice another tab stores takes the 3D box away, and its focus with it: the store
  // tells its listeners before React re-renders, while the box still has focus, so focus goes to
  // the switch once the flat cover shows.
  useEffect(
    () =>
      store.subscribe(() => {
        if (
          store.getSnapshot().choice?.mode === "2d" &&
          boxRef.current?.contains(document.activeElement)
        ) {
          refocusAfterFallback.current = true;
        }
      }),
    [store]
  );

  const game =
    view.kind === "3d" && isRested
      ? boxInputFor({ box, front, scene, name, year })
      : null;
  const probe = view.kind === "3d" && view.probe;
  // The renderer reads its options once, so a new scheme's colour, a change of probe or another
  // try after a failure remounts it.
  const mountKey = `${scene?.background ?? ""}:${probe}:${attempt}`;
  // Each remount is a new generation, even when its key returns to one that loaded before, as a
  // scheme that flips and flips back before the box between has loaded does, so it waits for its
  // own load and takes back the focus the first remount dropped.
  const [mount, setMount] = useState({ key: mountKey, generation: 0 });
  if (mountKey !== mount.key) {
    setMount({ key: mountKey, generation: mount.generation + 1 });
  }
  // A box taken away forgets its load, so the next one with the same key waits for its own.
  if (game === null && loadedMount !== null) {
    setLoadedMount(null);
  }
  // A hidden pane, as when Previous or Next puts another game in its place, frees its scene, which
  // draws again only once it shows and remounts. The flat front shows meanwhile, so the stage is
  // never an empty square while the scene loads again.
  const [hasSwitchShown, setHasSwitchShown] = useState(false);
  useLayoutEffect(
    () => () => {
      setLoadedMount(null);
      setHasSwitchShown(false);
    },
    []
  );
  // A new front, such as the cover a refresh brings in place of the placeholder, hides the box
  // until its texture settles, so the flat front shows meanwhile instead of a blank face. The
  // box's own cover or title card failure belonged to the old front, so the new one is tried in
  // 3D; a box the renderer could not lay out stays flat, since a new front does not change its
  // layout.
  if (frontKey !== loadedFrontKey) {
    setLoadedFrontKey(frontKey);
    setLoadedMount(null);
    if (failure === "cover-failed" || failure === "card-failed") {
      setFailure(null);
    }
  }
  const revealed = loadedMount === mount.generation;
  // Shown, flat or in 3D, or never to be in 3D: whatever hides the box later shows its flat front.
  if (
    firstShow.isWaiting &&
    (revealed || view.kind === "2d" || box.size === null || isForcedColors)
  ) {
    firstShow.settle();
  }
  // A check that gives no verdict leaves the flat front, as a page the server rendered keeps it.
  useEffect(() => {
    if (canCheck && store.getSnapshot().device === null) {
      setHasNoVerdict(true);
    }
  }, [canCheck, store]);
  const awaiting = awaitingLook({
    isWaiting: firstShow.isWaiting && !hasNoVerdict,
    carried,
  });
  // The loading line ends in the ready line once the box shows. Going flat, by the switch or a
  // fallback, drops either, so 3D that later returns by itself says nothing unless it is slow to
  // show. A remount or a new front hides the box again, which drops the ready line too, so it
  // never claims a box the visitor cannot see.
  if (loadLine !== "none" && view.kind !== "3d") {
    setLoadLine("none");
  } else if (loadLine === "loading" && revealed) {
    setLoadLine("ready");
  } else if (loadLine === "ready" && !revealed) {
    setLoadLine("none");
  }
  // 3D nobody pressed "Try 3D" for, still hidden behind the flat cover while the switch offers to
  // cancel it.
  const loadingQuietly = view.kind === "3d" && !revealed && loadLine === "none";

  const label =
    box.size === null ? null : switchLabel({ state: view, revealed });
  // Until it first shows, the switch waits out a quiet load, so "Cancel 3D" comes only with the
  // loading line. A switch already shown stays, since it may have focus.
  const shownLabel = loadingQuietly && !hasSwitchShown ? null : label;
  if (shownLabel !== null && !hasSwitchShown) {
    setHasSwitchShown(true);
  }

  useEffect(() => {
    if (!loadingQuietly) {
      return;
    }

    const timer = setTimeout(
      () => setLoadLine("loading"),
      LOADING_LINE_DELAY_MS
    );
    return () => clearTimeout(timer);
  }, [loadingQuietly]);

  useEffect(() => {
    currentMount.current = mount.generation;
  }, [mount.generation]);

  useLayoutEffect(() => {
    frontKind.current = front.kind;
  }, [front.kind]);

  // A box shown again after the remount takes focus back, unless the visitor has moved it since.
  // A box the scheme changed under after it was mounted is about to be remounted, so the refocus
  // waits for the newer mount.
  useEffect(() => {
    const from = refocusBoxFrom.current;
    if (from === null || from === mount.generation || !revealed) {
      return;
    }

    refocusBoxFrom.current = null;
    if (focusIsLost()) {
      boxRef.current?.querySelector("canvas")?.focus();
    }
  }, [mount.generation, revealed]);

  // Hiding the box makes it inert, which drops its focus: that blur is remembered, any other is not.
  useEffect(() => {
    const wrapper = boxRef.current;
    if (wrapper === null) {
      return;
    }

    const listeners = new AbortController();
    wrapper.addEventListener(
      "focusin",
      () => {
        boxHadFocus.current = true;
      },
      { signal: listeners.signal }
    );
    wrapper.addEventListener(
      "focusout",
      () => {
        if (!wrapper.hasAttribute("inert")) {
          boxHadFocus.current = false;
        }
      },
      { signal: listeners.signal }
    );
    // Space is none of the box's keys, and would scroll the page from under it.
    wrapper.addEventListener(
      "keydown",
      (event) => {
        if (event.key === " ") {
          event.preventDefault();
        }
      },
      { signal: listeners.signal }
    );
    return () => listeners.abort();
  }, []);

  // A box hidden while it had focus takes it back once it shows, unless focus has moved since.
  useEffect(() => {
    if (!revealed || !boxHadFocus.current) {
      return;
    }

    if (focusIsLost()) {
      boxRef.current?.querySelector("canvas")?.focus();
    }
  }, [revealed]);

  // A turn button that lost focus to the switch as the box hid takes it back once the buttons
  // show again, unless the visitor has moved focus or pressed the switch since.
  useEffect(() => {
    const index = refocusTurn.current;
    if (!revealed || index === null) {
      return;
    }

    refocusTurn.current = null;
    if (document.activeElement === switchRef.current) {
      turnButtonsOf(turnsRoomRef.current)[index]?.focus();
    }
  }, [revealed]);

  // A box remounted by a scheme change dropped focus to the page before it failed, so focus it
  // held then counts as focus it has. The fallback ends the wait for it to show. A fallback that
  // moves focus to the switch announces its reason.
  function keepFocusOnFallback() {
    const active = document.activeElement;
    const remountDroppedFocus =
      refocusBoxFrom.current !== null && focusIsLost();
    refocusBoxFrom.current = null;
    if (
      stageRef.current?.contains(active) ||
      (active !== null && active === switchRef.current) ||
      remountDroppedFocus
    ) {
      refocusAfterFallback.current = true;
      setIsLineAnnounced(true);
    }
  }

  // A game the scene cannot lay out is the app's fault, unlike a browser without WebGL or a lost
  // context, so only it is logged.
  function handleFailure(reason: GameBoxFailure, cause?: unknown) {
    keepFocusOnFallback();
    if (reason === "scene-failed") {
      logError({
        message: "Game box scene failed",
        error: cause,
        fields: { gameId: bggId, reason: "scene_failed" },
      });
      setFailure("draw-failed");
      return;
    }
    store.reportFailure(reason);
  }

  // The box's 3D scene is mounted, its probe starting with each mount, and whether the
  // collection's wall drew beside it then, on a sheet.
  const isDrawing = game !== null && load.kind === "loaded";
  const wasWallDrawingAtStart = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: each remount starts a new probe, which records afresh.
  useEffect(() => {
    const isOverlapping = isDrawing && isWallDrawingBesideSheet();
    wasWallDrawingAtStart.current = isOverlapping;
    if (isOverlapping) {
      noteRenderersOverlap();
    }
  }, [isDrawing, mountKey]);

  // On a sheet over a collection whose 3D wall drew beside the box during its probe, the frame
  // times were shared with the wall's, so the box goes flat for this visit without the verdict
  // being stored.
  function handleSlow() {
    keepFocusOnFallback();
    if (
      isSharedSlowVerdict({
        isOtherDrawing: isWallDrawingBesideSheet(),
        wasOtherDrawingAtStart: wasWallDrawingAtStart.current,
      })
    ) {
      store.reportSlowForVisit();
      return;
    }
    store.reportSlow();
  }

  // A box whose front failed would show a blank face, so the flat front stays instead, with the
  // line saying why, and focus the hidden box held goes to the switch. A title card that failed
  // says 3D could not draw the box, since the game may have no cover, whether its painting threw
  // or the browser gave it no canvas to paint on. The reason follows the front showing when the
  // load failed. Only a throw is the app's fault, so only it is logged; a cover that did not load
  // is not logged either.
  function handleLoad({ failedArtwork, frontFailureCause }: GameBoxLoadResult) {
    if (frontFailureCause !== undefined) {
      logError({
        message: "Game box title card failed",
        error: frontFailureCause,
        fields: { gameId: bggId, reason: "title_card_failed" },
      });
    }
    if (failedArtwork.includes("front")) {
      if (boxHadFocus.current && focusIsLost()) {
        boxHadFocus.current = false;
        switchRef.current?.focus();
      }
      keepFocusOnFallback();
      setFailure(frontKind.current === "card" ? "card-failed" : "cover-failed");
      return;
    }
    setLoadedMount(mount.generation);
  }

  function handleStep(action: ViewKey) {
    stepperRef.current?.step(action);
  }

  function handleTurnsFocusDropped(index: number) {
    refocusTurn.current = index;
    switchRef.current?.focus();
  }

  // Trying 3D again after this box's own failure retries it without recording a choice, so a
  // device nobody chose for keeps its frame-time probe.
  function handleSwitch() {
    refocusTurn.current = null;
    setIsLineAnnounced(true);
    if (view.kind === "3d") {
      store.choose("2d");
      return;
    }

    setFailure(null);
    setAttempt(attempt + 1);
    setLoadLine("loading");
    if (load.kind === "failed") {
      loader.load();
    }
    if (state.kind !== "3d") {
      store.choose("3d");
    }
  }

  const options: GameBoxOptions = {
    background: scene?.background ?? "",
    keyboard: {
      label: `${name} box`,
      description: BOX_KEYS_DESCRIPTION,
      className: focusClassName,
    },
    onLoad: handleLoad,
    onFailure: handleFailure,
  };
  // Unset while the tokens are, so the renderer's own font applies rather than an empty family.
  if (scene !== null) {
    options.titleCardFont = scene.font;
  }
  if (probe) {
    options.onSlow = handleSlow;
  }

  return {
    viewerRef,
    state: view,
    front,
    cardTokens,
    GameBox: load.kind === "loaded" ? load.GameBox : null,
    game,
    options,
    mountKey,
    isDrawing,
    revealed,
    awaiting,
    still: carried === null ? null : carried.picture,
    // Only a box that shows can be stepped: not flat, and not while it loads or is hidden.
    turnsShown: game !== null && revealed,
    // A box with no size can only be shown flat, so there is nothing to switch to.
    line: box.size === null ? null : boxLine({ state: view, loadLine }),
    // Until the visitor presses the switch, or a fallback moves focus to it, the line is set
    // quietly, so the device check's verdict is not announced on every page; from then on it
    // speaks.
    isLineAnnounced,
    switchLabel: shownLabel,
    stageRef,
    switchRef,
    boxRef,
    stepperRef,
    turnsRoomRef,
    handleSwitch,
    handleStep,
    handleTurnsFocusDropped,
  };
}
