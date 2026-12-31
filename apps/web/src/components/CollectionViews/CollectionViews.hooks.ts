import {
  type FocusEvent,
  type KeyboardEvent,
  type RefObject,
  startTransition,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { WallView } from "@meeplewall/renderer/types";
import { useWallSlot } from "@/components/CollectionWall/CollectionWall.hooks";
import type { BoxLift } from "@/components/CollectionWall/CollectionWall.types";
import { COVER_WAIT_MS } from "@/components/GameBoxViewer/GameBoxViewer.constants";
import type { CardTokens } from "@/components/GameBoxViewer/GameBoxViewer.types";
import type { CollectionFront } from "@/lib/collection/collection-box";
import type {
  CollectionQuery,
  CollectionView,
} from "@/lib/collection/collection-state";
import type { BaseGameCard } from "@/lib/collection/collections";
import {
  FIRST_NEAR_COUNT,
  NEAR_REACH,
  NEAR_REACH_KEPT,
} from "./CollectionViews.constants";
import {
  firstIndexWhere,
  frontImageOf,
  panelPlacementOf,
  START_PLACEMENT,
} from "./CollectionViews.data";
import type {
  CoverMemory,
  FrontImageState,
  LoadedImage,
  NearRange,
  SpineDisclosure,
  SpinePanelPlacement,
} from "./CollectionViews.types";

/**
 * What an entry knows of its cover, held by the entry since its front mounts anew each time it
 * nears the window, which must neither start a wait again nor ask again for a file that failed. A
 * pending cover's wait is over COVER_WAIT_MS after the entry mounts, as the game page waits, so a
 * cover the image processor never stores settles on the title card.
 */
export function useCoverMemory(front: CollectionFront): CoverMemory {
  const [hasWaitEnded, setHasWaitEnded] = useState(false);
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const isPending = front.kind === "pending";

  useEffect(() => {
    if (!isPending) {
      return;
    }
    const timer = setTimeout(() => setHasWaitEnded(true), COVER_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isPending]);

  return { hasWaitEnded, failedSrc, onFail: setFailedSrc };
}

/**
 * The file an image element shows: the candidate its `srcset` chose, else its `src` where the
 * browser reports no choice.
 */
function shownSrcOf(element: HTMLImageElement): string {
  if (element.currentSrc) {
    return element.currentSrc;
  }

  return element.src;
}

/**
 * The image a front shows, or null for the title card, which also stands in once the image fails
 * to load and once a pending cover's wait is over, and the file it shows once loaded. A failure,
 * or a load, the server-rendered image met before scripts ran is caught on mount.
 */
export function useFrontImage({
  front,
  memory,
}: {
  front: CollectionFront;
  memory: CoverMemory;
}): FrontImageState {
  const { hasWaitEnded, failedSrc, onFail } = memory;
  const image = frontImageOf({ front, hasWaitEnded });
  const [loaded, setLoaded] = useState<LoadedImage | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const src = image === null ? null : image.src;

  useEffect(() => {
    const element = imageRef.current;
    if (element?.complete && element.naturalWidth === 0) {
      onFail(src);
    } else if (element?.complete && src !== null) {
      setLoaded({ src, shownSrc: shownSrcOf(element) });
    }
  }, [src, onFail]);

  function handleError() {
    onFail(src);
  }

  function handleLoad() {
    const element = imageRef.current;
    if (element !== null && src !== null) {
      setLoaded({ src, shownSrc: shownSrcOf(element) });
    }
  }

  const shown = image !== null && image.src === failedSrc ? null : image;
  return {
    image: shown,
    imageRef,
    shownSrc:
      shown !== null && loaded !== null && loaded.src === shown.src
        ? loaded.shownSrc
        : null,
    handleError,
    handleLoad,
  };
}

/**
 * What the wall draws the front from: the file the 2D image shows once loaded, the title card, or
 * nothing yet. A spine shows no image and its box loads none, so it is placed at once.
 */
function wallImageSrcOf({
  frontImage,
  showsImage,
}: {
  frontImage: FrontImageState;
  showsImage: boolean;
}): string | null | undefined {
  if (frontImage.image === null) {
    return null;
  }
  if (!showsImage) {
    return frontImage.image.src;
  }
  if (frontImage.shownSrc === null) {
    return undefined;
  }

  return frontImage.shownSrc;
}

/**
 * An entry's box: the image its 2D front shows, and its slot on the view's wall, which draws the
 * same front in 3D over the slot while the view is 3D.
 */
export function useEntryBox({
  record,
  tokens,
  view,
  memory,
  slotRef,
  liftRef,
}: {
  record: BaseGameCard;
  tokens: CardTokens;
  view: WallView;
  /** From `useCoverMemory`. */
  memory: CoverMemory;
  /** The element the box draws over. */
  slotRef: RefObject<HTMLElement | null>;
  /** What turns the box, from `useBoxLift`; a spine's box never turns. */
  liftRef?: RefObject<BoxLift> | undefined;
}) {
  const frontImage = useFrontImage({
    front: record.box.front,
    memory,
  });
  const { isDrawn } = useWallSlot({
    bggId: record.bggId,
    box: record.box,
    imageSrc: wallImageSrcOf({
      frontImage,
      showsImage: view !== "spine",
    }),
    name: record.name,
    year: record.year,
    tokens,
    view,
    slotRef,
    liftRef,
  });

  return { frontImage, isDrawn };
}

/** The entries built whole before the list is measured. */
const FIRST_RANGE: NearRange = { start: 0, end: FIRST_NEAR_COUNT };

/** The entries of `list` within `NEAR_REACH` window heights of the window, by index. */
function nearRangeOf(list: HTMLUListElement): NearRange {
  const { children } = list;
  const margin = window.innerHeight * NEAR_REACH;
  function boxOf(index: number): DOMRect | undefined {
    return children[index]?.getBoundingClientRect();
  }

  return {
    start: firstIndexWhere({
      count: children.length,
      isPast: (index) => (boxOf(index)?.bottom ?? 0) >= -margin,
    }),
    end: firstIndexWhere({
      count: children.length,
      isPast: (index) => (boxOf(index)?.top ?? 0) > window.innerHeight + margin,
    }),
  };
}

/**
 * The entries near the window, by index, measured from the list as it is laid out and again as the
 * page scrolls, the window or the list resizes, or the list changes (`listKey`). They reach well
 * past the window and are measured anew only once it nears their end, so a scroll redraws the list
 * once in a while and not on every step. Another view starts from the first entries again, since
 * one that fits more games in the window would leave the next building all of them.
 */
export function useNearRange({
  listRef,
  view,
  listKey,
}: {
  listRef: RefObject<HTMLUListElement | null>;
  view: CollectionView;
  /** What the list shows; a new value says its entries moved. */
  listKey: unknown;
}): NearRange {
  const [range, setRange] = useState(FIRST_RANGE);
  const [measuredView, setMeasuredView] = useState(view);
  if (view !== measuredView) {
    setMeasuredView(view);
    setRange(FIRST_RANGE);
  }
  const measure = useEffectEvent(() => {
    const list = listRef.current;
    // A page the router hides lays nothing out, and rects of no size would say every entry is near.
    if (list === null || list.getClientRects().length === 0) {
      return;
    }
    // The entries just outside the range tell whether it still reaches far enough either way.
    const { children } = list;
    const kept = window.innerHeight * NEAR_REACH_KEPT;
    const before = children[Math.min(range.start, children.length) - 1];
    const after = children[range.end];
    if (
      (before?.getBoundingClientRect().bottom ?? -Infinity) >= -kept ||
      (after?.getBoundingClientRect().top ?? Infinity) <=
        window.innerHeight + kept
    ) {
      setRange(nearRangeOf(list));
    }
  });

  // biome-ignore lint/correctness/useExhaustiveDependencies: the view and the key are what say the entries moved.
  useLayoutEffect(() => {
    measure();
  }, [view, listKey]);

  useEffect(() => {
    const listeners = new AbortController();
    const { signal } = listeners;
    window.addEventListener("scroll", () => measure(), {
      signal,
      passive: true,
    });
    window.addEventListener("resize", () => measure(), { signal });
    const list = listRef.current;
    if (list === null || typeof ResizeObserver !== "function") {
      return () => listeners.abort();
    }
    const observer = new ResizeObserver(() => measure());
    observer.observe(list);
    return () => {
      listeners.abort();
      observer.disconnect();
    };
  }, [listRef]);

  return range;
}

/**
 * `query` as the entries far from the window follow it: in a render of its own that gives way to
 * the visitor, after the one that shows it on the near entries. `useDeferredValue` would not do: the
 * view may already draw in a deferred render, where React hands the new value over at once.
 */
export function useFollowedQuery(query: CollectionQuery): CollectionQuery {
  const [followed, setFollowed] = useState(query);

  useEffect(() => {
    startTransition(() => setFollowed(query));
  }, [query]);

  return followed;
}

/** Measures where a spine's list opens, from the entry's and the list's boxes as laid out now. */
function placePanel(entry: Element | null): SpinePanelPlacement {
  const list = entry?.parentElement;
  if (entry === null || list === null || list === undefined) {
    return START_PLACEMENT;
  }

  return panelPlacementOf({
    entry: entry.getBoundingClientRect(),
    list: list.getBoundingClientRect(),
    isRightToLeft: getComputedStyle(list).direction === "rtl",
  });
}

/**
 * The spine's expansion list as a disclosure: its count button opens and closes it, and Escape,
 * from the button or the list, closes it and puts focus back on the button. Focus moving to
 * something outside the entry closes it too, so it never covers the next row's spines for a
 * keyboard, as does a click outside the entry (a scroll is not one). It opens toward the side of
 * the row with room, measured on open, and closes when the window's width changes, since that
 * room changes with it. It closes too as the router hides the page, which keeps its state.
 */
export function useSpineDisclosure(): SpineDisclosure {
  const [isOpen, setIsOpen] = useState(false);
  const [placement, setPlacement] =
    useState<SpinePanelPlacement>(START_PLACEMENT);
  const buttonRef = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => () => setIsOpen(false), []);

  useEffect(() => {
    if (!isOpen) {
      return;
    }
    const entry = buttonRef.current?.closest("li");
    const openedWidth = window.innerWidth;
    const listeners = new AbortController();
    // A completed click, not a press: a touch scroll starts with a press and ends with no click.
    document.addEventListener(
      "click",
      (event) => {
        if (event.target instanceof Node && entry?.contains(event.target)) {
          return;
        }
        setIsOpen(false);
      },
      { signal: listeners.signal }
    );
    // A phone resizes the window as its address bar folds away; only a new width moves the room.
    window.addEventListener(
      "resize",
      () => {
        if (window.innerWidth !== openedWidth) {
          setIsOpen(false);
        }
      },
      { signal: listeners.signal }
    );
    return () => listeners.abort();
  }, [isOpen]);

  function handleToggle() {
    if (!isOpen) {
      setPlacement(placePanel(buttonRef.current?.closest("li") ?? null));
    }
    setIsOpen(!isOpen);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || !isOpen) {
      return;
    }
    event.preventDefault();
    setIsOpen(false);
    buttonRef.current?.focus();
  }

  // Only focus that lands outside closes it: a click on the list's own text sends focus to the
  // page with no new target, and a click outside is handled above.
  function handleBlur(event: FocusEvent<HTMLElement>) {
    const next = event.relatedTarget;
    if (next instanceof Node && !event.currentTarget.contains(next)) {
      setIsOpen(false);
    }
  }

  return {
    isOpen,
    placement,
    buttonRef,
    handleToggle,
    handleKeyDown,
    handleBlur,
  };
}
