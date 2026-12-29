import {
  type FocusEvent,
  type KeyboardEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import type { WallView } from "@meeplewall/renderer/types";
import { useWallSlot } from "@/components/CollectionWall/CollectionWall.hooks";
import { COVER_WAIT_MS } from "@/components/GameBoxViewer/GameBoxViewer.constants";
import type { CardTokens } from "@/components/GameBoxViewer/GameBoxViewer.types";
import type { CollectionFront } from "@/lib/collection/collection-box";
import type { BaseGameCard } from "@/lib/collection/collections";
import {
  frontImageOf,
  panelPlacementOf,
  START_PLACEMENT,
} from "./CollectionViews.data";
import type {
  FrontImageState,
  LoadedImage,
  SpineDisclosure,
  SpinePanelPlacement,
} from "./CollectionViews.types";

/**
 * Whether a pending cover's wait is over: COVER_WAIT_MS after the front mounts, as the game page
 * waits, so a cover the image processor never stores settles on the title card.
 */
function useCoverWait(front: CollectionFront): boolean {
  const [hasWaitEnded, setHasWaitEnded] = useState(false);
  const isPending = front.kind === "pending";

  useEffect(() => {
    if (!isPending) {
      return;
    }
    const timer = setTimeout(() => setHasWaitEnded(true), COVER_WAIT_MS);
    return () => clearTimeout(timer);
  }, [isPending]);

  return hasWaitEnded;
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
export function useFrontImage(front: CollectionFront): FrontImageState {
  const hasWaitEnded = useCoverWait(front);
  const image = frontImageOf({ front, hasWaitEnded });
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<LoadedImage | null>(null);
  const imageRef = useRef<HTMLImageElement>(null);
  const src = image === null ? null : image.src;

  useEffect(() => {
    const element = imageRef.current;
    if (element?.complete && element.naturalWidth === 0) {
      setFailedSrc(src);
    } else if (element?.complete && src !== null) {
      setLoaded({ src, shownSrc: shownSrcOf(element) });
    }
  }, [src]);

  function handleError() {
    setFailedSrc(src);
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
export function useEntryBox<Slot extends HTMLElement>({
  record,
  tokens,
  view,
}: {
  record: BaseGameCard;
  tokens: CardTokens;
  view: WallView;
}) {
  const frontImage = useFrontImage(record.box.front);
  const wallSlot = useWallSlot<Slot>({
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
  });

  return { frontImage, wallSlot };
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
