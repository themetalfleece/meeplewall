import {
  createContext,
  type RefObject,
  use,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type {
  BoxWallHandle,
  BoxWallOptions,
  WallBoxStatus,
} from "@meeplewall/renderer/types";
import { BoxTravelContext } from "@/components/BoxTravel/BoxTravel.hooks";
import { COLLECTION_3D_STORAGE_KEY } from "@/components/CollectionViews/CollectionViews.constants";
import {
  BoxViewStore,
  UNCHECKED_SNAPSHOT,
} from "@/components/GameBoxViewer/BoxViewStore";
import { TAB_DEVICE_VERDICT } from "@/components/GameBoxViewer/DeviceVerdict";
import {
  CORAL_CARD_TOKENS,
  DARK_SCHEME_QUERY,
  LOADING_LINE_DELAY_MS,
  SHELF_CARD_TOKENS,
  TITLE_CARD_FONT_TOKEN,
} from "@/components/GameBoxViewer/GameBoxViewer.constants";
import { resolveBoxView } from "@/components/GameBoxViewer/GameBoxViewer.data";
import type {
  BoxViewSnapshot,
  CardTokens,
  LoadLine,
} from "@/components/GameBoxViewer/GameBoxViewer.types";
import { WALL_DRAWING_ATTRIBUTE } from "@/components/GameSheet/GameSheet.constants";
import {
  isBoxDrawingOnSheet,
  isSharedSlowVerdict,
  noteRenderersOverlap,
} from "@/components/GameSheet/GameSheet.hooks";
import { useForcedColors } from "@/lib/display/forced-colors";
import { logError } from "@/lib/errors/logger.client";
import { BoxWallLoader } from "./BoxWallLoader";
import { READY_LINE_CLEAR_MS } from "./CollectionWall.constants";
import {
  loggedFailureOf,
  slotProgressOf,
  wallBoxInputOf,
  wallCardOf,
  wallLine,
  wallRoomOf,
  wallSwitchLabel,
  wallViewOf,
} from "./CollectionWall.data";
import type {
  CollectionWallState,
  SlotProgress,
  UseWallSlotOptions,
  WallPalette,
  WallSlot,
  WallSlotHost,
} from "./CollectionWall.types";

/**
 * The tab's store for the collection views' 3D: its own choices and slow verdict under
 * `meeplewall:collection-3d` and its own lost context, apart from the game page's, with the
 * device verdict the two share. A test provides a fresh one.
 */
export const CollectionBoxViewStoreContext = createContext(
  new BoxViewStore({
    storage: BoxViewStore.browserStorage,
    storageKey: COLLECTION_3D_STORAGE_KEY,
    inspectDevice: TAB_DEVICE_VERDICT.read,
  })
);

/**
 * The tab's loader of the wall's code. A test provides one that starts loaded, or one whose
 * import fails; the page uses this shared one, so the chunks load once per visit.
 */
export const BoxWallLoaderContext = createContext(
  new BoxWallLoader({
    importMountBoxWall: () =>
      import("@meeplewall/renderer/mountBoxWall").then(
        (renderer) => renderer.mountBoxWall
      ),
  })
);

/** The mounted wall a view's slots place their boxes on, or null while the view is flat. */
export const WallContext = createContext<WallSlotHost | null>(null);

/** Every card colour token a slot may draw with: each shelf's and coral's. */
const CARD_COLOR_TOKENS = [
  ...new Set(
    [...Object.values(SHELF_CARD_TOKENS), CORAL_CARD_TOKENS].flatMap(
      (tokens) => [tokens.background, tokens.ink]
    )
  ),
];

function readUncheckedSnapshot(): BoxViewSnapshot {
  return UNCHECKED_SNAPSHOT;
}

function readNothingOnServer(): null {
  return null;
}

/**
 * The palette as last read from the root's computed style, so a render reads no style; read again
 * after the scheme changes, and after the last view reading it goes, since the tokens may differ
 * when one is next shown.
 */
const paletteCache: { snapshot: string | null; readers: number } = {
  snapshot: null,
  readers: 0,
};

function subscribeToScheme(onChange: () => void): () => void {
  const query = window.matchMedia(DARK_SCHEME_QUERY);
  paletteCache.readers += 1;

  function handleChange() {
    paletteCache.snapshot = null;
    onChange();
  }

  query.addEventListener("change", handleChange);
  return () => {
    query.removeEventListener("change", handleChange);
    paletteCache.readers -= 1;
    if (paletteCache.readers === 0) {
      paletteCache.snapshot = null;
    }
  };
}

/** A token's value with its whitespace collapsed, since a font stack may span lines. */
function readToken(style: CSSStyleDeclaration, token: string): string {
  return style.getPropertyValue(token).replaceAll(/\s+/g, " ").trim();
}

/**
 * The font and every card colour, one per line, so the snapshot is a string that compares by
 * value; read from the style once per scheme.
 */
function readPaletteSnapshot(): string {
  if (paletteCache.snapshot !== null) {
    return paletteCache.snapshot;
  }

  const style = getComputedStyle(document.documentElement);
  paletteCache.snapshot = [TITLE_CARD_FONT_TOKEN, ...CARD_COLOR_TOKENS]
    .map((token) => readToken(style, token))
    .join("\n");
  return paletteCache.snapshot;
}

/** Each card token already logged as unset, so a page of slots logs it once. */
const loggedUnsetTokens = new Set<string>();

/** Logs a card token the stylesheet leaves unset, once per page. */
function logUnsetTokens({
  bggId,
  tokens,
  palette,
}: {
  bggId: number;
  tokens: CardTokens;
  palette: WallPalette;
}) {
  for (const token of [tokens.background, tokens.ink]) {
    if (palette.colors.has(token) || loggedUnsetTokens.has(token)) {
      continue;
    }

    loggedUnsetTokens.add(token);
    logError({
      message: "Collection wall card token unset",
      error: null,
      fields: { gameId: bggId, token },
    });
  }
}

function subscribeToNothing(): () => void {
  return () => undefined;
}

/**
 * The card colours and font as the root's computed style resolves them in the current scheme,
 * read again whenever the system switches between light and dark, since the renderer takes
 * colour strings, not CSS variables. Read only while the wall is wanted, so a flat view reads no
 * style. Null on the server, while unwanted and while the font token is unset.
 */
function useWallPalette({ wanted }: { wanted: boolean }): WallPalette | null {
  const snapshot = useSyncExternalStore(
    wanted ? subscribeToScheme : subscribeToNothing,
    wanted ? readPaletteSnapshot : readNothingOnServer,
    readNothingOnServer
  );

  // The slots' boxes are rebuilt for a new palette, so it keeps its identity until a value changes.
  return useMemo(() => {
    if (snapshot === null) {
      return null;
    }
    const [font = "", ...values] = snapshot.split("\n");
    if (font === "") {
      return null;
    }

    const colors = new Map<string, string>();
    for (const [index, token] of CARD_COLOR_TOKENS.entries()) {
      const value = values[index] ?? "";
      if (value !== "") {
        colors.set(token, value);
      }
    }
    return { colors, font };
  }, [snapshot]);
}

/** Runs `mount` once the browser has painted the commit that asked for it, so the 2D view paints first. */
function afterNextPaint(mount: () => void): () => void {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const frame = requestAnimationFrame(() => {
    timeout = setTimeout(mount, 0);
  });

  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
  };
}

/**
 * The collection view's 3D: whether it shows, from its own store and the shared device verdict,
 * the one switch and line for the whole view, and the wall the slots draw on. The device is
 * checked and the wall's code loaded only once there are games to show and the view turns 3D,
 * and the wall mounts after the 2D view has painted. A wall that cannot draw, a lost context or a
 * slow device leaves every slot flat, with the game page's line saying why. Under forced colours
 * the view stays flat with no switch and nothing stored, since a drawn box keeps its own colours.
 * Below 1200 px, a slow verdict the wall's probe reaches in frames it shared with a game's 3D
 * box on the sheet over it (`isSharedSlowVerdict`) turns the view flat for this visit only and is
 * not stored. The host carries `WALL_DRAWING_ATTRIBUTE` while a wall is mounted, for that box to
 * tell the same.
 */
export function useCollectionWall({
  hasEntries: hasGames,
}: {
  hasEntries: boolean;
}): CollectionWallState {
  const forcedColors = useForcedColors();
  const hasEntries = hasGames && !forcedColors;
  const store = use(CollectionBoxViewStoreContext);
  const loader = use(BoxWallLoaderContext);
  const travel = use(BoxTravelContext);
  const snapshot = useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    readUncheckedSnapshot
  );
  const load = useSyncExternalStore(
    loader.subscribe,
    loader.getSnapshot,
    loader.getSnapshot
  );
  const state = resolveBoxView(snapshot);
  const view = wallViewOf({ state, load });
  const palette = useWallPalette({
    wanted: hasEntries && view.kind === "3d",
  });
  // How many times the visitor has asked for 3D again: each gives the host a new element, so a
  // fresh wall mounts in it.
  const [attempt, setAttempt] = useState(0);
  const [hostElement, setHostElement] = useState<HTMLDivElement | null>(null);
  const [handle, setHandle] = useState<BoxWallHandle | null>(null);
  // The wall a box last drew on, so the switch offers flat covers only once one shows.
  const [drawnOn, setDrawnOn] = useState<BoxWallHandle | null>(null);
  // The wall whose every placed box has drawn or will not, so the loading line goes even when
  // none draws.
  const [settledOn, setSettledOn] = useState<BoxWallHandle | null>(null);
  const [loadLine, setLoadLine] = useState<LoadLine>("none");
  const revealed = handle !== null && drawnOn === handle;
  const settled = handle !== null && settledOn === handle;
  const probe = view.kind === "3d" && view.probe;
  const mountBoxWall =
    view.kind === "3d" && load.kind === "loaded" ? load.mountBoxWall : null;
  const font = palette === null ? null : palette.font;

  if (loadLine !== "none" && view.kind !== "3d") {
    setLoadLine("none");
  } else if (loadLine === "loading" && revealed) {
    setLoadLine("ready");
  } else if (loadLine === "loading" && settled) {
    setLoadLine("none");
  } else if (loadLine === "ready" && !revealed) {
    setLoadLine("none");
  }
  const loadingQuietly =
    hasEntries &&
    view.kind === "3d" &&
    !revealed &&
    !settled &&
    loadLine === "none";

  useEffect(() => {
    if (hasEntries) {
      store.start();
    }
  }, [store, hasEntries]);

  useEffect(() => {
    if (hasEntries && view.kind === "3d" && load.kind === "idle") {
      loader.load();
    }
  }, [hasEntries, view.kind, load.kind, loader]);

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

  // The ready line is only for a screen reader, so it leaves the tree once it has had time to be said.
  useEffect(() => {
    if (loadLine !== "ready") {
      return;
    }

    const timer = setTimeout(() => setLoadLine("none"), READY_LINE_CLEAR_MS);
    return () => clearTimeout(timer);
  }, [loadLine]);

  const handleFailure: NonNullable<BoxWallOptions["onFailure"]> =
    useEffectEvent((reason) => store.reportFailure(reason));
  // Whether a game's 3D box drew on a sheet over the view when the wall mounted, its probe starting.
  const wasBoxDrawingAtStart = useRef(false);
  // A verdict counted shared with a sheet's 3D box (it draws now, drew when the wall mounted, the
  // two have drawn together this visit, or its own probe already went slow beside the wall) turns
  // the view flat for this visit without being stored; the probe is not taken off, since that
  // would mount the wall afresh.
  const handleSlow = useEffectEvent(() => {
    if (
      isSharedSlowVerdict({
        isOtherDrawing: isBoxDrawingOnSheet(),
        wasOtherDrawingAtStart: wasBoxDrawingAtStart.current,
      })
    ) {
      store.reportSlowForVisit();
      return;
    }
    store.reportSlow();
  });

  // The renderer reads its options once, so a new font, a change of probe or another try mounts
  // a fresh wall. The host is only there while games show.
  useEffect(() => {
    const container = hostElement;
    if (mountBoxWall === null || container === null || font === null) {
      return;
    }

    let mounted: BoxWallHandle | null = null;
    const cancelMount = afterNextPaint(() => {
      mounted = mountBoxWall({
        container,
        options: {
          titleCardFont: font,
          onFailure: (reason) => handleFailure(reason),
          onSlow: probe ? () => handleSlow() : undefined,
        },
      });
      container.setAttribute(WALL_DRAWING_ATTRIBUTE, "");
      wasBoxDrawingAtStart.current = isBoxDrawingOnSheet();
      if (wasBoxDrawingAtStart.current) {
        noteRenderersOverlap();
      }
      setHandle(mounted);
    });
    return () => {
      cancelMount();
      container.removeAttribute(WALL_DRAWING_ATTRIBUTE);
      mounted?.unmount();
      setHandle(null);
    };
  }, [mountBoxWall, font, probe, hostElement]);

  // A box travelling from an entry hides that entry's box on the mounted wall.
  useEffect(() => {
    if (handle === null) {
      return;
    }
    travel.attachWall(handle);
    return () => travel.detachWall(handle);
  }, [handle, travel]);

  // Trying 3D again after the code failed to load fetches it afresh; it records the visitor's
  // choice only where the view was flat by a choice or a verdict.
  function handleSwitch() {
    if (view.kind === "3d") {
      store.choose("2d");
      return;
    }

    setAttempt(attempt + 1);
    setLoadLine("loading");
    if (load.kind === "failed") {
      loader.load();
    }
    if (state.kind !== "3d") {
      store.choose("3d");
    }
  }

  // Each placed slot's progress, per wall, so a new wall starts with none.
  const slotProgressRef = useRef(
    new WeakMap<BoxWallHandle, Map<HTMLElement, SlotProgress>>()
  );

  // Kept the same while the wall and the palette are, so a key typed in the rail redraws no slot.
  const host = useMemo(() => {
    if (handle === null || palette === null) {
      return null;
    }
    const known = slotProgressRef.current.get(handle);
    const slotProgress = known ?? new Map<HTMLElement, SlotProgress>();
    slotProgressRef.current.set(handle, slotProgress);

    // A far slot says nothing until it is near, so only the slots near the screen are waited on.
    function settle() {
      const near = [...slotProgress.values()].filter(
        (progress) => progress !== "far"
      );
      const isSettled =
        near.length > 0 && near.every((progress) => progress === "settled");
      setSettledOn(isSettled ? handle : null);
    }

    return {
      handle,
      palette,
      reportProgress: ({
        element,
        progress,
      }: {
        element: HTMLElement;
        progress: SlotProgress;
      }) => {
        slotProgress.set(element, progress);
        settle();
      },
      reportDrawn: () => setDrawnOn(handle),
      forgetSlot: (element: HTMLElement) => {
        slotProgress.delete(element);
        settle();
      },
    };
  }, [handle, palette]);

  const redraw = useCallback(() => handle?.redraw(), [handle]);

  return {
    switchLabel: hasEntries ? wallSwitchLabel({ state: view, revealed }) : null,
    line: hasEntries ? wallLine({ state: view, loadLine }) : null,
    revealed,
    ...wallRoomOf({ state: view, isForcedColors: forcedColors }),
    redraw,
    handleSwitch,
    attempt,
    setHostElement,
    host,
  };
}

/**
 * Places a slot's box on the view's wall while the wall is mounted, drawing the front the slot
 * shows now, and says whether it has drawn, so the slot hides its own front under it. The wall
 * builds the box only while the slot is within a screen of the window, and the slot places it only
 * once its 2D image has loaded, so the box loads the file the browser already has. A box it could
 * not lay out or whose title card would not paint stays flat in its slot and is logged, since it
 * is the app's fault, as is a card token the stylesheet leaves unset; a cover that did not load
 * draws the title card, or leaves a pouch flat, unlogged. The box is placed again only when what it
 * draws changes, not each time the page is handed equal games.
 */
export function useWallSlot<Slot extends HTMLElement>({
  bggId,
  box,
  imageSrc,
  name,
  year,
  tokens,
  view,
}: UseWallSlotOptions): WallSlot<Slot> {
  const host = use(WallContext);
  const slotRef = useRef<Slot>(null);
  const liftRef = useRef({ hovered: false, focused: false });
  const [status, setStatus] = useState<WallBoxStatus["kind"]>("waiting");
  const handle = host === null ? null : host.handle;
  const card =
    host === null
      ? null
      : wallCardOf({ name, year, tokens, palette: host.palette });
  const input =
    card === null || imageSrc === undefined
      ? null
      : wallBoxInputOf({ box, imageSrc, card, view });
  // What the box draws, as a value, so equal games handed anew place nothing again.
  const inputKey = input === null ? null : JSON.stringify(input);
  const isCardUnset = host !== null && card === null;

  const readInput = useEffectEvent(() => input);
  const handleStatus = useEffectEvent(
    ({ element, next }: { element: HTMLElement; next: WallBoxStatus }) => {
      const logReason = next.kind === "failed" ? loggedFailureOf(next) : null;
      if (next.kind === "failed" && logReason !== null) {
        logError({
          message: "Collection wall box failed",
          error: next.cause,
          fields: { gameId: bggId, reason: logReason },
        });
      }
      host?.reportProgress({ element, progress: slotProgressOf(next) });
      if (next.kind === "drawn") {
        host?.reportDrawn();
      }
      setStatus(next.kind);
    }
  );
  const reportUnsetCard = useEffectEvent((element: HTMLElement) => {
    if (host === null) {
      return;
    }

    logUnsetTokens({ bggId, tokens, palette: host.palette });
    host.reportProgress({ element, progress: "settled" });
  });
  const forgetSlot = useEffectEvent((element: HTMLElement) => {
    host?.forgetSlot(element);
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: the key says what the box draws, read through `readInput`.
  useEffect(() => {
    const element = slotRef.current;
    const placed = readInput();
    if (element === null || handle === null || placed === null) {
      return;
    }

    handle.setBox({
      element,
      box: placed,
      onStatus: (next) => handleStatus({ element, next }),
    });
    // A lift asked for before the box was placed, as a pointer already over the slot.
    const { hovered, focused } = liftRef.current;
    if (hovered || focused) {
      handle.setLifted({ element, lifted: true });
    }
    return () => {
      handle.removeBox(element);
      forgetSlot(element);
      setStatus("waiting");
    };
  }, [handle, inputKey]);

  // A slot whose card colours the stylesheet leaves unset is never placed, so it counts as failed.
  useEffect(() => {
    const element = slotRef.current;
    if (element === null || handle === null || !isCardUnset) {
      return;
    }

    reportUnsetCard(element);
    return () => forgetSlot(element);
  }, [handle, isCardUnset]);

  function setLifted() {
    const element = slotRef.current;
    const { hovered, focused } = liftRef.current;
    if (handle !== null && element !== null) {
      handle.setLifted({ element, lifted: hovered || focused });
    }
  }

  function handlePointerEnter() {
    liftRef.current.hovered = true;
    setLifted();
  }

  function handlePointerLeave() {
    liftRef.current.hovered = false;
    setLifted();
  }

  function handleFocus() {
    liftRef.current.focused = true;
    setLifted();
  }

  function handleBlur() {
    liftRef.current.focused = false;
    setLifted();
  }

  return {
    slotRef,
    isDrawn: handle !== null && status === "drawn",
    handlePointerEnter,
    handlePointerLeave,
    handleFocus,
    handleBlur,
  };
}

/**
 * Draws the wall again whenever `elementRef`'s element changes size, as the view does when the
 * divider moves or a game's pane opens or closes beside it: its slots move with no scroll and no
 * window resize.
 */
export function useRedrawOnResize({
  elementRef,
  redraw,
}: {
  elementRef: RefObject<HTMLElement | null>;
  redraw: () => void;
}): void {
  useEffect(() => {
    const element = elementRef.current;
    if (element === null || typeof ResizeObserver !== "function") {
      return;
    }

    const observer = new ResizeObserver(() => redraw());
    observer.observe(element);
    return () => observer.disconnect();
  }, [elementRef, redraw]);
}
