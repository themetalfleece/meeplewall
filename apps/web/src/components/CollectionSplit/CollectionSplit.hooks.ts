import {
  createContext,
  type KeyboardEvent,
  type PointerEvent,
  type RefObject,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import { useParams, useRouter } from "next/navigation";
import type { BoxTravel } from "@/components/BoxTravel/BoxTravel";
import { BoxTravelContext } from "@/components/BoxTravel/BoxTravel.hooks";
import { isPlainClick } from "@/components/CollectionBrowser/CollectionBrowser.data";
import { BoxViewStore } from "@/components/GameBoxViewer/BoxViewStore";
import {
  PANE_ATTRIBUTE,
  PANE_TITLE_ATTRIBUTE,
  SHEET_HEIGHTS,
} from "@/components/GameSheet/GameSheet.constants";
import {
  CLOSING_ATTRIBUTE,
  focusPaneTitle,
  handOverSheet,
  isSheetScreen,
  navigationsNoted,
  noteNavigation,
  noteRoutedState,
  reopenSheet,
  SheetStoreContext,
  slideSheetAway,
  slideSheetIn,
  slideSheetOut,
} from "@/components/GameSheet/GameSheet.hooks";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import { followedSearch } from "@/lib/collection/collection-state";
import { isKeyboardClick } from "@/lib/display/keyboard-click";
import { pinnedBarHeight } from "@/lib/display/pinned-bar";
import { gameNameOf } from "@/lib/game/game-link";
import {
  HeldNavigations,
  type NavigationFailure,
} from "@/lib/navigation/held-navigations";
import { holdInWindow, letGoInWindow } from "@/lib/navigation/hold-in-window";
import {
  type CollectionPath,
  collectionPathOf,
  isSameCollectionPath,
  parseGameId,
} from "@/lib/navigation/route-params";
import {
  CLOSE_TAKEN_ATTRIBUTE,
  DIVIDER_CLICK_SLOP_PX,
  FAILURE_ATTRIBUTE,
  GAME_CLOSING_ATTRIBUTE,
  LINKED_STATE_ATTRIBUTE,
  REDUCED_MOTION_QUERY,
  RESOURCE_TIMINGS_KEPT,
  SHOWN_GAME_ATTRIBUTE,
  SPLIT_ATTRIBUTE,
  SPLIT_IDS,
  SPLIT_SHARE,
} from "./CollectionSplit.constants";
import {
  canMoveShare,
  centredScrollTop,
  clampShare,
  shareAfterClick,
  shareAfterKey,
  shareLimitsOf,
  shareOfPaneWidth,
} from "./CollectionSplit.data";
import type {
  CancelOptions,
  CloseOptions,
  DividerDrag,
  GameLoading,
  GameOpeningSource,
  ReopenFocus,
  ShareLimits,
  SplitCookieJar,
} from "./CollectionSplit.types";
import { GameOpening } from "./GameOpening";
import { SplitStore } from "./SplitStore";
import { TagPicks } from "./TagPicks";

/** The browser's cookies, which the split keeps its share in beside storage. */
const BROWSER_COOKIES: SplitCookieJar = {
  read: () => document.cookie,
  write: (assignment) => {
    // biome-ignore lint/suspicious/noDocumentCookie: the Cookie Store API is missing from browsers the site supports.
    document.cookie = assignment;
  },
};

/** The tab's split share. A test provides a fresh one. */
export const SplitStoreContext = createContext(
  new SplitStore({
    storage: BoxViewStore.browserStorage,
    cookies: BROWSER_COOKIES,
  })
);

/** How the tab's open game was reached. A test provides a fresh one. */
export const GameOpeningContext = createContext(new GameOpening());

/** Takes a tag pressed on the open game to the collection. A test provides a fresh one. */
export const TagPicksContext = createContext(new TagPicks());

/** The page's failed navigations, held for a retry. A test provides a fresh one. */
export const HeldNavigationsContext = createContext(new HeldNavigations());

/**
 * Gives up the game still on its way, as Escape does, and says whether there was one. Set by the
 * split for the collection and the pane inside it.
 */
export const CancelOpeningContext = createContext<
  (options?: CancelOptions) => boolean
>(() => false);

/** Whether the pane tells of a failed game above what it shows, which then need not say it too. */
export const FailureToldContext = createContext(false);

/** Closes the pane around it, as Escape does. */
export const ClosePaneContext = createContext<(options?: CloseOptions) => void>(
  () => undefined
);

/**
 * Whether the router's navigation to a game the visitor opened is still running, while the pane
 * leaves Escape to the split, which cancels the game.
 */
export const GameLoadingContext = createContext(false);

/**
 * Whether the pane still waits for a game the visitor opened, which it marks busy until the game
 * arrives, past the navigation's end while the game streams in.
 */
export const GameAwaitedContext = createContext(false);

/**
 * Tells the split that the pane shows what the visitor opened, the game or its not-found page,
 * so the status line stops saying it is loading.
 */
export const GameArrivedContext = createContext<() => void>(() => undefined);

/** Forgets a game on its way as the one the pane shows closes, the status line with it. */
export const ForgetOpeningContext = createContext<() => void>(() => undefined);

/** How far, in px, a pane's top may sit from the window's and still be at its top. */
const PANE_AT_TOP_PX = 1;

/** The attribute on a followed link while the game it opens is on its way. */
export const LOADING_ATTRIBUTE = "data-game-loading";

/** What went wrong with the page's own navigation, held for a retry, or null with none held. */
export function useNavigationFailure(): NavigationFailure | null {
  const held = use(HeldNavigationsContext);

  return useSyncExternalStore(
    held.subscribe,
    held.getSnapshot,
    HeldNavigations.getServerSnapshot
  );
}

/** The game open beside the collection, or null on the collection alone. */
export function useOpenGameId(): number | null {
  const { gId } = useParams();

  return typeof gId === "string" ? parseGameId(gId) : null;
}

/**
 * Whether the address is a game's in the collection, a malformed one too, whose pane then holds
 * the game's heading or its not-found page's.
 */
export function useIsGameRoute(): boolean {
  const { gId } = useParams();

  return typeof gId === "string";
}

/**
 * The pane's share of the room beside the rail once mounted, the stored one or the default; null
 * on the server and while the page hydrates, when the cookie's style rule holds it.
 */
export function useSplitShare(): number | null {
  const store = use(SplitStoreContext);

  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    SplitStore.getServerSnapshot
  );
}

/**
 * How a followed link opens a game, or null when it opens none of this collection's from the view
 * or the pane.
 */
function openingSourceOf({
  link,
  target,
  here,
}: {
  link: HTMLAnchorElement;
  target: CollectionPath | null;
  here: CollectionPath | null;
}): GameOpeningSource | null {
  if (
    target === null ||
    here === null ||
    target.gameSegment === null ||
    !isSameCollectionPath({ first: target, second: here })
  ) {
    return null;
  }
  if (link.closest(`[${PANE_ATTRIBUTE}]`) !== null) {
    return "pane";
  }
  if (link.closest(`#${SPLIT_IDS.view}`) !== null) {
    return "view";
  }

  return null;
}

/**
 * The query string a link is followed with: the rail's own state, which the link may not have yet,
 * except where the pane's links name another one on purpose (`followedSearch`).
 */
function searchOf({
  link,
  current,
}: {
  link: HTMLAnchorElement;
  current: string | null;
}): string {
  if (current === null) {
    return link.search;
  }
  const rendered = link
    .closest(`[${PANE_ATTRIBUTE}]`)
    ?.querySelector(`[${LINKED_STATE_ATTRIBUTE}]`)
    ?.getAttribute(LINKED_STATE_ATTRIBUTE);
  if (rendered === null || rendered === undefined) {
    return current;
  }

  return followedSearch({ link: link.search, rendered, current });
}

/** Whether a link in the open game's pane leads back to the collection, closing the game. */
function closesGame({
  link,
  target,
  here,
}: {
  link: HTMLAnchorElement;
  target: CollectionPath | null;
  here: CollectionPath | null;
}): boolean {
  return (
    target !== null &&
    here !== null &&
    here.gameSegment !== null &&
    target.gameSegment === null &&
    isSameCollectionPath({ first: target, second: here }) &&
    link.closest(`[${PANE_ATTRIBUTE}]`) !== null
  );
}

/** Input types that take typing, where Escape belongs to the field. */
const TEXT_INPUT_TYPES = new Set([
  "text",
  "search",
  "email",
  "url",
  "tel",
  "password",
  "number",
  "date",
  "datetime-local",
  "month",
  "time",
  "week",
]);

/** Whether a key went to a text field, a select or editable text, whose own Escape comes first. */
function isTextEntry(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) {
    return TEXT_INPUT_TYPES.has(target.type);
  }
  if (
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement
  ) {
    return true;
  }

  return target instanceof HTMLElement && target.isContentEditable;
}

/** Whether an Escape is the page's to take: unhandled, not typed into a field nor a dialog's. */
function isPageEscape(event: globalThis.KeyboardEvent): boolean {
  return (
    event.key === "Escape" &&
    !event.defaultPrevented &&
    document.querySelector("dialog[open]") === null &&
    !isTextEntry(event.target)
  );
}

/**
 * Follows the links that open, change or close the game beside the collection, and records how
 * each game was opened: a plain click in the view or the pane on a link to one of this
 * collection's games, or on the pane's way back to the collection, and Back or Forward. The
 * router never scrolls the page for such a link, as it would whenever the pane's top had scrolled
 * above the window with the collection's end. Beside the collection a pane the visitor opens is
 * brought to the window's top instead (`useGamePane`); as a sheet over it the game leaves the
 * collection where the visitor had it. A modified click opens the link
 * elsewhere, so it is left to the browser and records nothing. Returns whether the router is
 * still navigating to the game it opens, whether the pane still waits for that game, for it to be
 * marked busy, its name, for the pane to say it is loading, and whether it was opened
 * from the collection with no game open, for the page to show its pane at once.
 * A request that fails on the way is held for a retry (`HeldNavigations`), which is told of each
 * navigation, so it says nothing of a game the visitor has left and leaves no page waiting for it.
 */
export function useCollectionLinks(): GameLoading {
  const opening = use(GameOpeningContext);
  const travel = use(BoxTravelContext);
  const held = use(HeldNavigationsContext);
  const failure = useNavigationFailure();
  const hasFailed = failure !== null;
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingName, setPendingName] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<HTMLAnchorElement | null>(
    null
  );
  const [isFromCollection, setIsFromCollection] = useState(false);
  // From the open until the pane shows what was opened, which may stream in after the router's
  // navigation ends, so the status line says it is loading for the whole wait.
  const [isAwaiting, setIsAwaiting] = useState(false);
  // The skeleton's sheet of a game cancelled on its way, kept while it slides out.
  const [isSkeletonLeaving, setIsSkeletonLeaving] = useState(false);
  const [arrive] = useState(() => () => {
    held.arrive();
    setIsAwaiting(false);
  });
  const [forget] = useState(() => () => {
    arrive();
    setPendingName(null);
    setPendingLink(null);
    setIsFromCollection(false);
  });
  // A game is on its way while the router's navigation to it is: a close, or an Escape that
  // cancelled the game, holds no link, so neither marks anything busy.
  const isLoading = isPending && pendingLink !== null;

  // The link followed carries a loading mark while its game is on its way, which the stylesheet
  // shows after a short delay, so a fast open does not flicker.
  useEffect(() => {
    if (!isLoading || hasFailed || pendingLink === null) {
      return;
    }
    pendingLink.setAttribute(LOADING_ATTRIBUTE, "");
    return () => pendingLink.removeAttribute(LOADING_ATTRIBUTE);
  }, [isLoading, hasFailed, pendingLink]);

  // No stage is coming for the travelling box to land on.
  useEffect(() => {
    if (hasFailed) {
      travel.cancel();
    }
  }, [hasFailed, travel]);

  useEffect(() => {
    performance.setResourceTimingBufferSize?.(RESOURCE_TIMINGS_KEPT);
    held.watch({
      refresh: () => router.refresh(),
      isShown: isGameShown,
      isLoadingCode,
      load: (address) => window.location.assign(address),
    });
    const leaveByHistory = () => {
      leaveForAddress(held);
      held.renderedSearch.readEntry();
    };
    held.show(collectionPathOf(window.location.pathname));
    // The router keeps a collection the visitor left, what it still waited for included.
    if (held.isHolding) {
      leaveByHistory();
    } else {
      held.renderedSearch.readEntry();
    }
    window.addEventListener("popstate", leaveByHistory);
    return () => {
      window.removeEventListener("popstate", leaveByHistory);
      held.leave({ to: window.location.pathname, isWaiting: false });
      held.show(null);
      // What was on its way here says nothing of the next collection's address.
      noteRoutedState(null);
    };
  }, [held, router]);

  useEffect(() => {
    const listeners = new AbortController();
    document.addEventListener(
      "click",
      (event) => {
        if (!isPlainClick(event) || !(event.target instanceof Element)) {
          return;
        }
        const link = event.target.closest("a[href]");
        if (
          !(link instanceof HTMLAnchorElement) ||
          link.origin !== window.location.origin ||
          (link.target !== "" && link.target !== "_self") ||
          link.hasAttribute("download")
        ) {
          return;
        }
        const target = collectionPathOf(link.pathname);
        const here = collectionPathOf(window.location.pathname);
        const source = openingSourceOf({ link, target, here });
        if (source === null && !closesGame({ link, target, here })) {
          // The router follows it to another page, unless it only moves within this one, or the
          // rail takes it: its links lead to the collection's own address, and keep a game open.
          const isRailLink =
            target !== null &&
            here !== null &&
            target.gameSegment === null &&
            isSameCollectionPath({ first: target, second: here });
          const isWithinPage =
            link.hash !== "" && link.pathname === window.location.pathname;
          if (!isRailLink && !isWithinPage) {
            held.leave({ to: link.pathname, isWaiting: false });
          }
          return;
        }
        event.preventDefault();
        noteNavigation();
        // Closing a game changes nothing of the collection beside it.
        const search =
          source === null
            ? (held.search ?? link.search)
            : searchOf({ link, current: held.search });
        const address = `${link.pathname}${search}${link.hash}`;
        function navigate() {
          startTransition(() => {
            router.push(address, { scroll: false });
          });
        }
        if (source === null || target === null || here === null) {
          held.leave({ to: link.pathname, isWaiting: false });
          setPendingName(null);
          setPendingLink(null);
          setIsFromCollection(false);
          setIsAwaiting(false);
          const pane = link.closest<HTMLElement>(`[${PANE_ATTRIBUTE}]`);
          if (pane !== null) {
            closePane({
              pane,
              travel,
              opening,
              navigate,
              isInstant: isKeyboardClick(event),
            });
          }
          return;
        }
        const isByKeyboard = isKeyboardClick(event);
        opening.record({
          source,
          focused: document.activeElement,
          isByKeyboard,
        });
        if (source === "view") {
          opening.noteEntry(link);
          if (openPane() === null) {
            opening.noteLeft(window.scrollY);
          } else if (here.gameSegment === null) {
            // Still on the collection, over another game's skeleton.
            opening.forgetLeftUnlessAt(window.scrollY);
          }
        }
        const bggId =
          target.gameSegment === null ? null : parseGameId(target.gameSegment);
        // The router is at the game already, or is again as a close is undone.
        const isSameGame =
          here.gameSegment !== null &&
          bggId !== null &&
          parseGameId(here.gameSegment) === bggId;
        // Unless its request failed, or has yet to be answered.
        const isShown = isSameGame && isGameShown(link.pathname);
        held.leave({ to: address, isWaiting: !isShown, linkedSearch: search });
        noteRoutedState({ pathname: null, search });
        // A close the visitor undoes takes focus back into the pane, off the entry it covers.
        reopenClosingPanes({
          focus: isSameGame ? "title" : "none",
          isInstant: isByKeyboard,
        });
        // A pane on the page has narrowed the view by now; one still to come does as it mounts.
        if (openPane() !== null) {
          keepEntryInPlace(opening);
        }
        travel.cancel();
        if (source === "view" && bggId !== null) {
          if (here.gameSegment === null && !isByKeyboard) {
            travel.start({ link, bggId });
          } else {
            travel.carry({ link, bggId });
          }
        }
        setPendingName(isShown ? null : gameNameOf(link));
        setPendingLink(isSameGame ? null : link);
        setIsFromCollection(!isSameGame && here.gameSegment === null);
        setIsAwaiting(!isShown);
        navigate();
      },
      { capture: true, signal: listeners.signal }
    );
    window.addEventListener(
      "popstate",
      () => {
        noteNavigation();
        travel.cancel();
        setPendingName(null);
        setPendingLink(null);
        setIsFromCollection(false);
        setIsAwaiting(false);
        // Back or Forward to a game shows a pane the visitor was closing again; to the collection
        // it stays gone.
        const path = collectionPathOf(window.location.pathname);
        if (path !== null && path.gameSegment !== null) {
          reopenClosingPanes({ focus: "covered", isInstant: false });
        }
        opening.record({ source: "history", focused: null });
      },
      { signal: listeners.signal }
    );
    return () => listeners.abort();
  }, [held, opening, router, travel]);
  /**
   * Gives up a game the visitor opened that is still on its way, at once, staying on what the
   * page shows, the collection or the game open beside it, which the pane then leaves open: the
   * busy mark and the status line go at once, and the open is cancelled behind them by navigating
   * to the address the page still shows, unless the caller writes one next: a second navigation to
   * it would be one request too many, for an answer the router no longer expects. Returns whether
   * there was one.
   */
  function cancel({
    isAddressWrittenNext = false,
    isInstant = false,
  }: CancelOptions = {}): boolean {
    if (!isLoading || collectionPathOf(window.location.pathname) === null) {
      return false;
    }
    noteNavigation();
    leaveForAddress(held);
    // The copy on its way to the game goes back to its entry from where it is.
    if (isInstant) {
      travel.cancel();
    } else {
      travel.recall();
    }
    moveFocusOffGivenUp({ isFromCollection, openedFrom: opening.focused });
    // Below 1200 px the skeleton's sheet slides out as a close does, from where it stands.
    const skeleton = isFromCollection
      ? document.querySelector<HTMLElement>(`[${PANE_ATTRIBUTE}][data-open]`)
      : null;
    if (skeleton !== null && !isSheetScreen()) {
      const path =
        pendingLink === null ? null : collectionPathOf(pendingLink.pathname);
      const segment = path?.gameSegment ?? null;
      closeBeside({
        pane: skeleton,
        opening,
        bggId: segment === null ? null : parseGameId(segment),
      });
    }
    if (skeleton !== null && isSheetScreen()) {
      setIsSkeletonLeaving(true);
      slideSheetAway({
        sheet: skeleton,
        done: () => setIsSkeletonLeaving(false),
        isInstant,
      });
      // Marked closing once its slide has started, as a close does, so a game opened
      // meanwhile shows it again.
      skeleton.setAttribute(GAME_CLOSING_ATTRIBUTE, String(navigationsNoted()));
    }
    setPendingName(null);
    setPendingLink(null);
    setIsFromCollection(false);
    setIsAwaiting(false);
    if (isAddressWrittenNext) {
      return true;
    }
    const search = held.search ?? window.location.search;
    const address = `${window.location.pathname}${search}`;
    noteRoutedState({ pathname: null, search });
    startTransition(() => {
      router.replace(address, { scroll: false });
    });

    return true;
  }

  // Escape cancels the game on its way. It reads the state the latest commit left, so an Escape
  // on the commit where the game arrives, before the effects run again, is left to the arrived
  // pane, which closes it.
  const handleLoadingEscape = useEffectEvent(
    (event: globalThis.KeyboardEvent) => {
      if (isPageEscape(event) && cancel({ isInstant: true })) {
        event.preventDefault();
      }
    }
  );
  useEffect(() => {
    function handleKeyDown(event: globalThis.KeyboardEvent) {
      handleLoadingEscape(event);
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);
  // A box still travelling when the collection leaves the page goes with it.
  useEffect(() => () => travel.cancel(), [travel]);

  return {
    isPending: isLoading,
    isAwaited: isLoading || isAwaiting,
    name: isLoading || isAwaiting ? pendingName : null,
    pathname: pendingLink?.pathname ?? null,
    isOpening: (isLoading && isFromCollection) || isSkeletonLeaving,
    arrive,
    forget,
    cancel,
  };
}

/**
 * Moves focus off what goes as the visitor gives a game up: from the pane shown for it on the
 * collection alone, back to what opened it, or from its failure notice above a game still open, to
 * that game's title. Focus on anything that stays is left there.
 */
function moveFocusOffGivenUp({
  isFromCollection,
  openedFrom,
}: {
  isFromCollection: boolean;
  openedFrom: Element | null;
}): void {
  const focused = document.activeElement;
  const pane = focused?.closest<HTMLElement>(`[${PANE_ATTRIBUTE}]`) ?? null;
  if (focused === null || pane === null) {
    return;
  }
  if (!isFromCollection) {
    if (focused.closest(`[${FAILURE_ATTRIBUTE}]`) !== null) {
      focusPaneTitle(pane);
    }
    return;
  }
  if (openedFrom instanceof HTMLElement && openedFrom.isConnected) {
    openedFrom.focus({ preventScroll: true });
  }
}

/**
 * Closes the game `pane` shows at once, before the router has the collection: the pane takes its
 * closing mark, which beside the collection takes it away and returns the split to the collection
 * alone, the collection in its place (`closeBeside`), and below 1200 px slides the sheet out.
 * Focus in the pane moves to the game's entry, which scrolls just into view first at any width
 * when it is off the window, and the game's box travels back to where the entry then rests.
 * `navigate` commits the collection's address behind it: at once beside the collection, once the
 * sheet has slid out below 1200 px. With `isInstant`, for a key, neither the box nor the sheet
 * moves: the pane goes at once at any width. A pane already closing is left to it.
 */
function closePane({
  pane,
  travel,
  opening,
  navigate,
  isInstant,
}: {
  pane: HTMLElement;
  travel: BoxTravel;
  opening: GameOpening;
  navigate: () => void;
  isInstant: boolean;
}): void {
  const path = collectionPathOf(window.location.pathname);
  if (
    pane.hasAttribute(GAME_CLOSING_ATTRIBUTE) ||
    path === null ||
    path.gameSegment === null
  ) {
    return;
  }
  const bggId = parseGameId(path.gameSegment);
  const isSheet = isSheetScreen();
  // The rail may have written the collection's address since, with the state it holds now.
  function navigateUnlessTaken() {
    if (!pane.hasAttribute(CLOSE_TAKEN_ATTRIBUTE)) {
      navigate();
    }
  }
  pane.removeAttribute(CLOSE_TAKEN_ATTRIBUTE);
  function leave() {
    // The sheet starts its slide first: the closing mark alone takes a pane away at once, and
    // the slide must start from the sheet where it stands.
    if (isSheet) {
      slideSheetOut({ sheet: pane, close: navigateUnlessTaken, isInstant });
    }
    closeBeside({ pane, opening, bggId });
    returnFocus({
      view: document.getElementById(SPLIT_IDS.view),
      bggId,
      pane,
    });
  }
  if (isInstant) {
    travel.cancel();
    leave();
  } else {
    travel.travelBack({ leave });
  }
  if (!isSheet) {
    navigate();
  }
}

/**
 * Shows again every pane the visitor was closing, for a navigation that came after the close
 * and leads to a game: the closing game's own entry, another game or Back to one. Below 1200 px
 * the sheet's slide out undoes itself once it ends (`slideSheetOut`).
 */
function reopenClosingPanes({
  focus,
  isInstant,
}: {
  focus: ReopenFocus;
  isInstant: boolean;
}): void {
  for (const pane of document.querySelectorAll<HTMLElement>(
    `[${GAME_CLOSING_ATTRIBUTE}]`
  )) {
    reopenPane({ pane, focus, isInstant });
  }
}

/**
 * Shows a closing or closed pane again: its closing marks go, and below 1200 px its sheet comes
 * back up from wherever its close had got to (`reopenSheet`), focus moving to its title as
 * `focus` says.
 */
function reopenPane({
  pane,
  focus,
  isInstant,
}: {
  pane: HTMLElement;
  focus: ReopenFocus;
  isInstant: boolean;
}): void {
  pane.removeAttribute(GAME_CLOSING_ATTRIBUTE);
  pane.removeAttribute(CLOSE_TAKEN_ATTRIBUTE);
  reopenSheet({ sheet: pane, isInstant });
  if (!isSheetScreen() || focus === "none") {
    return;
  }
  const focused = document.activeElement;
  if (
    focus === "title" ||
    (focused !== null && isUnderSheet({ element: focused, pane }))
  ) {
    focusPaneTitle(pane);
  }
}

/** Whether `element`, outside the open sheet `pane`, lies under it once it rests at its height. */
function isUnderSheet({
  element,
  pane,
}: {
  element: Element;
  pane: HTMLElement;
}): boolean {
  const percent = Number(pane.getAttribute("data-sheet-height"));
  if (
    !isSheetScreen() ||
    pane.contains(element) ||
    !Number.isFinite(percent) ||
    percent === 0
  ) {
    return false;
  }

  return (
    element.getBoundingClientRect().bottom > collectionWindowHeight(percent)
  );
}

/**
 * For the rail's write of a new state while a game closes: whether a pane is closing, in which
 * case the write goes to the collection's own address, the visitor's latest intent about the game,
 * and takes the close's place, so a sheet's slide that ends after it navigates nothing more.
 */
export function takeOverClosingNavigation(): boolean {
  const panes = document.querySelectorAll(`[${GAME_CLOSING_ATTRIBUTE}]`);
  for (const pane of panes) {
    pane.setAttribute(CLOSE_TAKEN_ATTRIBUTE, "");
  }

  return panes.length > 0;
}

/**
 * Whether a pane shows the game `pathname` names, or the page that says it cannot, rather than
 * its skeleton or another game. A pane that is closing still does.
 */
export function isGameShown(pathname: string): boolean {
  const segment = collectionPathOf(pathname)?.gameSegment ?? null;
  if (segment === null) {
    return false;
  }
  const marks = document.querySelectorAll(
    `[${PANE_ATTRIBUTE}][data-open] [${SHOWN_GAME_ATTRIBUTE}]`
  );

  return [...marks].some((mark) =>
    isSameGameSegment({
      first: segment,
      second: mark.getAttribute(SHOWN_GAME_ATTRIBUTE),
    })
  );
}

/**
 * Whether a script of the site's own is still on its way: one in the page the browser has no
 * timing for yet, which it takes as the script comes or fails. One marked for older browsers is
 * never fetched. A browser out of room for timings would say so of a script that has come, so
 * the page asks for more (`RESOURCE_TIMINGS_KEPT`).
 */
export function isLoadingCode(): boolean {
  return [...document.scripts].some(
    (script) =>
      !script.noModule &&
      script.src.startsWith(`${window.location.origin}/_next/`) &&
      performance.getEntriesByName(script.src).length === 0
  );
}

function isSameGameSegment({
  first,
  second,
}: {
  first: string;
  second: string | null;
}): boolean {
  const bggId = parseGameId(first);

  return (
    first === second ||
    (bggId !== null && second !== null && bggId === parseGameId(second))
  );
}

/**
 * Notes that the visitor is at the window's address and waits for nothing else there but its
 * game, where it names one that does not show yet.
 */
export function leaveForAddress(held: HeldNavigations): void {
  const { pathname, search, hash } = window.location;
  const isGame = (collectionPathOf(pathname)?.gameSegment ?? null) !== null;
  held.leave({
    to: `${pathname}${search}${hash}`,
    isWaiting: isGame && !isGameShown(pathname),
  });
}

/**
 * The game's pane: marked open while it shows, so the split lays itself out around it, and closed
 * by Escape from anywhere on the page, except one typed into a text field or one something else
 * took, back to the collection in the state it shows, at once (`closePane`); while
 * another game is on its way, Escape cancels that instead (`useCollectionLinks`). As a sheet below
 * 1200 px it slides in when the visitor opens it, swaps in place when another game takes its
 * place, and slides out before closing, but a key opens and closes it at once. The router keeps a pane it has left in a hidden part of
 * the page, so the mark is taken off while the pane is hidden and put back when it shows again,
 * with any slide or close the sheet was left at undone; the server renders it on.
 */
export function useGamePane() {
  const paneRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const opening = use(GameOpeningContext);
  const travel = use(BoxTravelContext);
  const isLoading = use(GameLoadingContext);
  const arrive = use(GameArrivedContext);
  const cancelOpening = use(CancelOpeningContext);
  const forgetOpening = use(ForgetOpeningContext);
  const held = use(HeldNavigationsContext);

  useLayoutEffect(() => {
    const pane = paneRef.current;
    if (pane === null) {
      return;
    }
    pane.style.removeProperty("transform");
    pane.removeAttribute(CLOSING_ATTRIBUTE);
    pane.removeAttribute(GAME_CLOSING_ATTRIBUTE);
    pane.setAttribute("data-open", "");
    // Beside the collection the view has just narrowed, which moves the entry followed in it.
    keepEntryInPlace(opening);
    // Beside the collection a pane the visitor opens meets the window's top before the box
    // measures where it lands and focus moves to its title.
    if (
      opening.source !== "load" &&
      opening.source !== "history" &&
      !isSheetScreen()
    ) {
      bringPaneToTop({ pane, opening });
    }
    // A page that loads with the game open shows the sheet in place, as does a key; one the visitor
    // opens otherwise slides.
    if (opening.source !== "load" && !opening.isByKeyboard && isSheetScreen()) {
      slideSheetIn(pane);
    }
    return () => {
      // Read before the attribute goes, which can end the slide's own transform.
      handOverSheet(pane);
      pane.removeAttribute("data-open");
    };
  }, [opening]);

  // A pane that renders after a navigation other than its own close, with its game still in the
  // address (a rail change that overtook the close), shows again: a pane never stays hidden on an
  // address that names its game. Its own close, re-rendering it on the way, notes none.
  useLayoutEffect(() => {
    const pane = paneRef.current;
    const mark = pane?.getAttribute(GAME_CLOSING_ATTRIBUTE);
    if (
      pane === null ||
      pane === undefined ||
      mark === null ||
      mark === undefined ||
      mark === String(navigationsNoted())
    ) {
      return;
    }
    const path = collectionPathOf(window.location.pathname);
    if (path !== null && path.gameSegment !== null) {
      reopenPane({ pane, focus: "none", isInstant: false });
    }
  });

  /** Back to the collection, in the state it shows, without scrolling the page. */
  function navigateToCollection() {
    const path = collectionPathOf(window.location.pathname);
    if (path === null || path.gameSegment === null) {
      return;
    }
    router.push(`${path.collection}${held.search ?? window.location.search}`, {
      scroll: false,
    });
  }

  /** Closes the game at once, the collection's address committing behind it. */
  function closeGame({ isInstant = false }: CloseOptions = {}) {
    const pane = paneRef.current;
    // The pane of a game on its way from the collection, whose address is still the
    // collection's: there is no game to close, only one to give up.
    const path = collectionPathOf(window.location.pathname);
    if (path?.gameSegment === null && cancelOpening({ isInstant })) {
      return;
    }
    if (path !== null) {
      held.leave({ to: path.collection, isWaiting: false });
    }
    // Not for a pane already closing, which would take a second count for a new navigation.
    if (pane?.hasAttribute(GAME_CLOSING_ATTRIBUTE) === false) {
      noteNavigation();
    }
    // Neither this game, still streaming in, nor another on its way is awaited any more.
    if (path === null || path.gameSegment === null) {
      arrive();
    } else {
      forgetOpening();
    }
    if (pane !== null) {
      closePane({
        pane,
        travel,
        opening,
        navigate: navigateToCollection,
        isInstant,
      });
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key !== "Escape" || event.defaultPrevented || isLoading) {
      return;
    }
    closeOnEscape(event);
  }

  // Escape closes the open game wherever focus is, as on the collection after Back or on the
  // divider, unless something took it first or it was typed into a field, as the search's own,
  // or another game is on its way, which it cancels instead.
  const handleDocumentEscape = useEffectEvent(
    (event: globalThis.KeyboardEvent) => {
      if (isPageEscape(event) && !isLoading) {
        closeOnEscape(event);
      }
    }
  );
  // Listened to from the commit the pane mounts in, so an Escape in the frames before its
  // effects run closes the game that just arrived rather than reaching no one.
  useLayoutEffect(() => {
    function handleEscape(event: globalThis.KeyboardEvent) {
      handleDocumentEscape(event);
    }
    document.addEventListener("keydown", handleEscape);
    return () => document.removeEventListener("keydown", handleEscape);
  }, []);

  /** Closes the game for an Escape the pane takes. */
  function closeOnEscape(event: { preventDefault: () => void }) {
    const path = collectionPathOf(window.location.pathname);
    if (path === null || path.gameSegment === null) {
      return;
    }
    event.preventDefault();
    closeGame({ isInstant: true });
  }

  return { paneRef, handleKeyDown, closeGame };
}

/**
 * Scrolls the page at once by as much as the entry followed in the view has moved since, where the
 * view has narrowed beside the game and wrapped anew, so the entry stays where the visitor had it.
 * `opening` notes the scroll, so closing the game can tell it from the visitor's own. The page
 * stays as it is under a sheet.
 */
function keepEntryInPlace(opening: GameOpening): void {
  const entry = opening.takeEntry();
  if (
    entry === null ||
    isSheetScreen() ||
    entry.element.getClientRects().length === 0
  ) {
    return;
  }
  const from = window.scrollY;
  scrollBackTo({ element: entry.element, top: entry.top });
  opening.noteScrolled({ from, to: window.scrollY });
}

/** Scrolls the page at once by as much as `element` has moved from `top` in the window. */
function scrollBackTo({
  element,
  top,
}: {
  element: Element;
  top: number;
}): void {
  const by = element.getBoundingClientRect().top - top;
  // The browser keeps scrolls to a fraction of a pixel.
  if (Math.abs(by) >= 1) {
    window.scrollTo({ top: window.scrollY + by, behavior: "instant" });
  }
}

/** The pane that shows on the page, a game's or the skeleton's, unless it is closing. */
function openPane(): HTMLElement | null {
  return document.querySelector<HTMLElement>(
    `[${PANE_ATTRIBUTE}][data-open]:not([${GAME_CLOSING_ATTRIBUTE}])`
  );
}

/**
 * Scrolls the page at once by just enough that `pane`, beside the collection, meets the window's
 * top, where its top would be above the window, as at the page's end with the footer in view, or
 * its title below the window's foot (the skeleton's placeholder for it while the game streams
 * in); a pane already at the window's top, or under the header with its title in view, scrolls
 * nothing. `opening` notes the scroll, so closing the game can tell it from the visitor's own.
 */
function bringPaneToTop({
  pane,
  opening,
}: {
  pane: HTMLElement;
  opening: GameOpening;
}): void {
  const top = pane.getBoundingClientRect().top;
  // The game's title, or its skeleton's placeholder while the game streams in.
  const title = pane.querySelector(`[${PANE_TITLE_ATTRIBUTE}]`);
  const isTitleBelow =
    title !== null && title.getBoundingClientRect().bottom > window.innerHeight;
  // A scroll lands the pane's top a fraction of a pixel off the window's, so within a pixel of
  // it the pane is at the top, and a second run, as Strict Mode's, scrolls nothing more.
  if (top < -PANE_AT_TOP_PX || (top > PANE_AT_TOP_PX && isTitleBelow)) {
    const current = window.scrollY;
    window.scrollTo({ top: current + top, behavior: "instant" });
    opening.noteScrolled({ from: current, to: window.scrollY });
  }
}

/**
 * Marks `pane` closing, which beside the collection takes it away at once and gives the view its
 * full width back, and keeps the collection in its place through that. A page the visitor has not
 * scrolled since they opened the game goes back to where they had it. One still on its smooth scroll
 * to the entry of a game previous or next opened shows that entry whole at once. Otherwise the entry of the
 * game, `bggId`, stays where it is in the window, or the page as it is with the entry off it. A
 * sheet, which changes no width, scrolls nothing.
 */
function closeBeside({
  pane,
  opening,
  bggId,
}: {
  pane: HTMLElement;
  opening: GameOpening;
  bggId: number | null;
}): void {
  const isBeside = !isSheetScreen();
  // Read before the mark, which moves the entry and can leave a page too short for its scroll.
  const left = opening.takeLeft();
  const leftAt = left?.openedAt === window.scrollY ? left.scrollY : null;
  const view = document.getElementById(SPLIT_IDS.view);
  const entry = bggId === null ? null : entryOf({ view, bggId });
  const box = entry?.getBoundingClientRect();
  // The mark holds the close's own navigation, so a later one can show the pane again.
  pane.setAttribute(GAME_CLOSING_ATTRIBUTE, String(navigationsNoted()));
  if (!isBeside) {
    return;
  }
  // The rest of the glide would run on through the widened view, and past the entry.
  if (opening.takeGlide() && entry !== null) {
    scrollJustIntoView(entry);
    holdScroll();
    return;
  }
  if (leftAt !== null) {
    window.scrollTo({ top: leftAt, behavior: "instant" });
    return;
  }
  if (
    entry !== null &&
    box !== undefined &&
    box.bottom > 0 &&
    box.top < window.innerHeight
  ) {
    scrollBackTo({ element: entry, top: box.top });
  }
}

/**
 * Holds the page where it is scrolled for the next two frames, before they are drawn. The opening
 * scrolls the page before the router pushes the game's address, so the browser kept that scroll
 * for the collection and returns to it just after Back shows the collection. A smooth scroll cut
 * short moves the page by one more step in the next frame.
 */
function holdScroll(): void {
  letGoInWindow();
  const top = window.scrollY;
  requestAnimationFrame(() => {
    window.scrollTo({ top, behavior: "instant" });
    requestAnimationFrame(() => window.scrollTo({ top, behavior: "instant" }));
  });
}

/**
 * Whether focus has nowhere to stay: on the page itself, or on an element no longer shown, taken
 * out of the layout or kept in it hidden, as the wall's switch is.
 */
function isFocusAdrift(focused: Element | null): boolean {
  return (
    focused === null ||
    focused === document.body ||
    focused.getClientRects().length === 0 ||
    window.getComputedStyle(focused).visibility !== "visible"
  );
}

/**
 * Whether the title of what `pane` now shows takes focus, given how it was reached (`source`) and
 * what had focus when a link opened it (`openedFrom`). Only an opening from the view, the pane or
 * the history moves focus, and then only when focus has nowhere to stay, is already in the pane,
 * is still on the link that opened it, or, after Back or Forward, sits on something the phone
 * sheet covers. Focus on the page's `main`, where an error page's retry or the skip link puts it,
 * moves to the title whatever the source. Focus the visitor put on anything else still shown
 * stays there.
 */
export function isTitleFocusDue({
  focused,
  pane,
  source,
  openedFrom,
}: {
  focused: Element | null;
  pane: HTMLElement;
  source: GameOpeningSource;
  openedFrom: Element | null;
}): boolean {
  // Only a retry or the skip link puts focus on the page's `main`, so the title takes it from
  // there however the game was reached.
  if (focused?.id === MAIN_CONTENT_ID) {
    return true;
  }
  if (source !== "view" && source !== "pane" && source !== "history") {
    return false;
  }

  return (
    isFocusAdrift(focused) ||
    (focused !== null && pane.contains(focused)) ||
    (source !== "history" && focused === openedFrom) ||
    (source === "history" &&
      focused !== null &&
      isUnderSheet({ element: focused, pane }))
  );
}

/**
 * Ends the wait for what the visitor opened, from a layout effect of something `marker` sits in
 * the pane beside, before anything there takes focus: the split stops saying it is loading, and
 * the pane's busy mark, which the next render drops, goes now, unless the router is still
 * navigating (`isLoading`), which keeps the pane busy. A state change in a layout effect commits
 * only after the effect, so focus moved in it would otherwise land in a pane still marked busy.
 * Returns the pane, or null with none around `marker`.
 */
export function endGameWait({
  marker,
  arrive,
  isLoading,
}: {
  marker: Element | null;
  arrive: () => void;
  isLoading: boolean;
}): HTMLElement | null {
  arrive();
  const pane = marker?.closest<HTMLElement>(`[${PANE_ATTRIBUTE}]`) ?? null;
  if (pane !== null && !isLoading) {
    pane.removeAttribute("aria-busy");
  }

  return pane;
}

/**
 * When a game arrives in the pane: the pane scrolls back to its top, and focus moves to the game's
 * title where the visitor opened it from the view or from the pane, unless focus has gone
 * elsewhere meanwhile. On Back or Forward, at any width, focus moves to the title when it was in
 * the pane, on the page itself, on something no longer shown or on something the phone sheet
 * covers, and stays on anything still shown outside the pane, the collection above the phone
 * sheet included. A direct load leaves focus where the page put it, unless a retry or the skip
 * link left it on the page's `main`. Both happen in the commit that shows the game, which also
 * ends the pane's busy wait, before the title takes focus. Returns the ref for an element the caller renders inside the pane.
 */
export function useGameArrival(bggId: number): RefObject<HTMLElement | null> {
  // An element inside the pane, whose ref is set before this hook's layout effect runs, as the
  // pane's own is not yet when the pane mounts with the game.
  const markerRef = useRef<HTMLElement>(null);
  const opening = use(GameOpeningContext);
  const arrive = use(GameArrivedContext);
  const isLoading = use(GameLoadingContext);

  // In the commit that shows the game, so focus never rests on the page or on the link the
  // arrival removed for a frame before the title takes it. The game's arrival ends the wait
  // first (`endGameWait`), so the title never takes focus in a pane still marked busy.
  // biome-ignore lint/correctness/useExhaustiveDependencies: each game that arrives ends the wait and resets the pane.
  useLayoutEffect(() => {
    const pane = endGameWait({ marker: markerRef.current, arrive, isLoading });
    if (pane === null) {
      return;
    }
    pane.scrollTop = 0;
    const isDue = isTitleFocusDue({
      focused: document.activeElement,
      pane,
      source: opening.source,
      openedFrom: opening.focused,
    });
    const title = pane.querySelector<HTMLElement>("h1[tabindex='-1']");
    if (isDue && title !== null) {
      title.focus({ preventScroll: true });
    }
  }, [bggId, opening]);

  return markerRef;
}

/**
 * The notice of a game that could not be loaded: the pane scrolls to its top as it shows, where it
 * stands above any game still open, its heading takes focus where the game's title would have
 * (`isTitleFocusDue`), Try again sends the held request again, and Close
 * gives the game up, or closes the pane once the address is already the game's.
 */
export function useGameFailureNotice(): {
  headingRef: RefObject<HTMLHeadingElement | null>;
  handleRetry: () => void;
  handleClose: (event: { detail: number }) => void;
} {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const opening = use(GameOpeningContext);
  const held = use(HeldNavigationsContext);
  const cancelOpening = use(CancelOpeningContext);
  const closePaneAround = use(ClosePaneContext);

  useEffect(() => {
    const heading = headingRef.current;
    const pane = heading?.closest<HTMLElement>(`[${PANE_ATTRIBUTE}]`) ?? null;
    if (pane === null) {
      return;
    }
    pane.scrollTop = 0;
    if (!isSheetScreen()) {
      bringPaneToTop({ pane, opening });
    }
    if (
      isTitleFocusDue({
        focused: document.activeElement,
        pane,
        source: opening.source,
        openedFrom: opening.focused,
      })
    ) {
      heading?.focus({ preventScroll: true });
    }
  }, [opening]);

  function handleRetry() {
    void held.retry();
  }

  function handleClose(event: { detail: number }) {
    const isInstant = isKeyboardClick(event);
    if (!cancelOpening({ isInstant })) {
      closePaneAround({ isInstant });
    }
  }

  return { headingRef, handleRetry, handleClose };
}

/**
 * How much of the window, from its top, the collection shows in: all of it, or what the phone
 * sheet, `sheetPercent` of the window tall, leaves above it.
 */
function collectionWindowHeight(sheetPercent: number | null): number {
  if (sheetPercent === null) {
    return window.innerHeight;
  }

  return (window.innerHeight * (100 - sheetPercent)) / 100;
}

/**
 * Scrolls the window at once so `entry` sits in the middle of what the collection shows in. Beside
 * the game it never scrolls past where the split ends in the window's foot, so the game's pane,
 * which sticks to the window's top, keeps its top in sight; above the phone sheet the page keeps
 * room under its end, so nothing caps it.
 */
function centreInWindow({
  entry,
  sheetPercent,
}: {
  entry: HTMLElement;
  /** The open phone sheet's height, in percent of the window's, or null with none. */
  sheetPercent: number | null;
}): void {
  const split =
    sheetPercent === null ? entry.closest(`[${SPLIT_ATTRIBUTE}]`) : null;
  const entryBox = entry.getBoundingClientRect();
  window.scrollTo({
    top: centredScrollTop({
      scrollY: window.scrollY,
      viewportHeight: collectionWindowHeight(sheetPercent),
      coveredTop: pinnedBarHeight(),
      entryTop: entryBox.top,
      entryHeight: entryBox.height,
      splitBottom: split === null ? null : split.getBoundingClientRect().bottom,
    }),
    behavior: "instant",
  });
  holdInWindow({ element: entry, top: entry.getBoundingClientRect().top });
}

/** Whether any part of `element` lies outside what the collection shows in, or under its bar. */
function isOffScreen({
  element,
  sheetPercent,
}: {
  element: Element;
  sheetPercent: number | null;
}): boolean {
  const rect = element.getBoundingClientRect();

  return (
    rect.top < pinnedBarHeight() ||
    rect.bottom > collectionWindowHeight(sheetPercent)
  );
}

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === "function" &&
    window.matchMedia(REDUCED_MOTION_QUERY).matches
  );
}

/**
 * The first shown entry of `bggId` in the view, a base game's or an expansion's line under one.
 * An expansion's line in a list the view keeps hidden, as a spine's is until opened, stands for
 * the nearest shown entry around it, its base game's. Null where the view shows none.
 */
function entryOf({
  view,
  bggId,
}: {
  view: HTMLElement | null;
  bggId: number;
}): HTMLElement | null {
  if (view === null) {
    return null;
  }
  const entries = view.querySelectorAll<HTMLElement>(
    `[data-entry-id="${bggId}"]`
  );
  for (const entry of entries) {
    if (isShown(entry)) {
      return entry;
    }
  }
  for (const entry of entries) {
    const around = shownEntryAround(entry);
    if (around !== null) {
      return around;
    }
  }

  return null;
}

function isShown(element: Element): boolean {
  return element.getClientRects().length > 0;
}

/** The nearest shown entry `entry` sits inside, or null where none is shown. */
function shownEntryAround(entry: HTMLElement): HTMLElement | null {
  let around = entry.parentElement?.closest<HTMLElement>("[data-entry-id]");
  while (around !== null && around !== undefined) {
    if (isShown(around)) {
      return around;
    }
    around = around.parentElement?.closest<HTMLElement>("[data-entry-id]");
  }

  return null;
}

/** Whether `element` goes with the closing `pane`: inside it, or the divider that resizes it. */
function isLeaving({
  element,
  pane,
}: {
  element: Element | null;
  pane: HTMLElement | null;
}): boolean {
  if (pane === null || element === null) {
    return false;
  }

  return (
    pane.contains(element) ||
    (pane.id !== "" && element.getAttribute("aria-controls") === pane.id)
  );
}

/**
 * Scrolls the window at once by as little as brings `entry` into it, its top first where it is
 * taller than the window. It measures against the window under a phone's pinned bar, not the page's scroll padding,
 * which still holds the sheet's room while the sheet slides out.
 */
function scrollJustIntoView(entry: HTMLElement): void {
  const box = entry.getBoundingClientRect();
  const topGap = box.top - pinnedBarHeight();
  let by = 0;
  if (topGap < 0) {
    by = topGap;
  } else if (box.bottom > window.innerHeight) {
    by = Math.min(box.bottom - window.innerHeight, topGap);
  }
  if (by !== 0) {
    window.scrollTo({ top: window.scrollY + by, behavior: "instant" });
  }
}

/**
 * The link that takes focus for `entry`: its name's, or for an expansion named without a link its
 * base game's around it.
 */
function entryLinkOf(entry: HTMLElement): HTMLElement | null {
  const own = entry.querySelector<HTMLElement>("a[href]");
  if (own !== null) {
    return own;
  }
  const around = shownEntryAround(entry);

  return around === null ? null : around.querySelector<HTMLElement>("a[href]");
}

/**
 * Puts focus on the closed game's entry where the view shows it, else on the view, when focus was
 * in the closing `pane` or on its divider, or on nothing shown. An expansion's entry with no link of its own
 * gives way to its base game's. An entry focus moves to that would be off screen once the
 * pane has gone scrolls just into view first, at once, at any width, so the box travels back to
 * it in the window; one the phone sheet merely covered stays where the visitor had it, and focus
 * left elsewhere scrolls nothing.
 */
function returnFocus({
  view,
  bggId,
  pane,
}: {
  view: HTMLElement | null;
  /** The closed game, or null for an address that names none. */
  bggId: number | null;
  /** The pane closing, or null once it has gone. */
  pane: HTMLElement | null;
}): void {
  const entry = bggId === null ? null : entryOf({ view, bggId });
  const focused = document.activeElement;
  if (!isFocusAdrift(focused) && !isLeaving({ element: focused, pane })) {
    return;
  }
  const link = entry === null ? null : entryLinkOf(entry);
  if (entry !== null && link !== null) {
    // Only an entry focus moves to scrolls, so a control the visitor uses stays in view.
    if (isOffScreen({ element: entry, sheetPercent: null })) {
      scrollJustIntoView(entry);
    }
    link.focus({ preventScroll: true });
    return;
  }
  view?.focus({ preventScroll: true });
}

/**
 * Follows the open game in the collection's view. A direct load onto a game whose entry is not
 * wholly in view, unless the visitor scrolled the page while it loaded or a reload put it back,
 * or Back or Forward onto a game, scrolls its entry into view at once; previous and next, or another game opened from the pane, scroll it into view only when it is off screen,
 * smoothly unless reduced motion is asked for; one opened from the view is left to
 * `keepEntryInPlace`. Closing the game puts focus back on its entry, or on the view where the
 * entry is not shown, when the pane took focus with it. Back also puts the page where the visitor
 * left the collection, as the browser would had the opening not scrolled it, or where that is no
 * longer known brings the closed game's entry into the window.
 */
export function useOpenEntry({
  openGameId,
  viewRef,
}: {
  openGameId: number | null;
  viewRef: RefObject<HTMLElement | null>;
}): void {
  const opening = use(GameOpeningContext);
  const sheets = use(SheetStoreContext);
  const shownRef = useRef<number | null>(null);

  useEffect(() => {
    const before = shownRef.current;
    shownRef.current = openGameId;
    const view = viewRef.current;
    if (openGameId === null) {
      if (before !== null) {
        // The entry of a game closed as soon as it opened may still be held in place.
        letGoInWindow();
        // Back and Forward close the game here; any other close has put the page in its place.
        const left = opening.takeLeft();
        const isPutBack = left !== null && !isSheetScreen();
        if (isPutBack && left.scrollY !== null) {
          window.scrollTo({ top: left.scrollY, behavior: "instant" });
        } else if (isPutBack) {
          const entry = entryOf({ view, bggId: before });
          if (entry !== null) {
            scrollJustIntoView(entry);
          }
        }
        returnFocus({ view, bggId: before, pane: null });
        if (isPutBack) {
          holdScroll();
        }
      }
      return;
    }
    if (before === openGameId || opening.source === "view") {
      return;
    }
    const entry = entryOf({ view, bggId: openGameId });
    if (entry === null) {
      return;
    }
    const sheetPercent = isSheetScreen()
      ? SHEET_HEIGHTS[sheets.getSnapshot()]
      : null;
    if (opening.source === "pane") {
      if (isOffScreen({ element: entry, sheetPercent })) {
        const isSmooth = !prefersReducedMotion();
        entry.scrollIntoView({
          block: "nearest",
          behavior: isSmooth ? "smooth" : "instant",
        });
        if (isSmooth) {
          opening.noteGlide();
        }
      }
      return;
    }
    // A direct load leaves an entry already wholly in view, above the sheet below 1200 px, where
    // the page put it, and a page the visitor has scrolled from its top while it loaded where
    // they put it.
    if (
      opening.source === "load" &&
      (window.scrollY !== 0 || !isOffScreen({ element: entry, sheetPercent }))
    ) {
      return;
    }

    centreInWindow({ entry, sheetPercent });
  }, [openGameId, viewRef, opening, sheets]);
}

/**
 * The room beside the rail that the view and the pane share, in pixels, from where the view
 * starts to where the pane ends less the divider, or null while the view is not laid out.
 */
function measureRoom({
  divider,
  pane,
}: {
  divider: HTMLElement | null;
  pane: HTMLElement | null;
}): number | null {
  const view = document.getElementById(SPLIT_IDS.view);
  if (
    divider === null ||
    pane === null ||
    view === null ||
    view.getClientRects().length === 0
  ) {
    return null;
  }

  return (
    pane.getBoundingClientRect().right -
    view.getBoundingClientRect().left -
    divider.getBoundingClientRect().width
  );
}

/**
 * The divider between the view and the pane: its share and limits as it says them, measured again
 * as the window or the pane resizes, and its keys and drag. Left and Right move it 5 points, Home
 * and End to its limits, each kept on the device at once; a drag follows the pointer it captured,
 * selects no text and scrolls nothing, and is kept on the device when it ends. A press released
 * where it began is a click, which steps the share 5 points toward the half clicked, so a single
 * pointer moves it without dragging.
 */
export function useSplitDivider(paneRef: RefObject<HTMLElement | null>) {
  const store = use(SplitStoreContext);
  const share = useSplitShare() ?? SPLIT_SHARE.initial;
  const dividerRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<DividerDrag | null>(null);
  const [roomPx, setRoomPx] = useState<number | null>(null);
  const limits: ShareLimits = shareLimitsOf(roomPx);
  const shown = clampShare({ share, limits });

  useEffect(() => {
    const pane = paneRef.current;
    const divider = dividerRef.current;
    function measure() {
      const room = measureRoom({ divider, pane });
      // A room that leaves no travel turns the divider into a plain rule, which takes no focus,
      // and below 1200 px it does not show at all, so focus on it moves to the game's title first
      // rather than falling to the page.
      if (
        divider !== null &&
        divider === document.activeElement &&
        (!canMoveShare(shareLimitsOf(room)) ||
          divider.getClientRects().length === 0)
      ) {
        focusPaneTitle(pane);
      }
      setRoomPx(room);
    }

    measure();
    if (typeof ResizeObserver !== "function") {
      return;
    }
    const observer = new ResizeObserver(measure);
    observer.observe(document.documentElement);
    if (pane !== null) {
      observer.observe(pane);
    }
    return () => observer.disconnect();
  }, [paneRef]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = shareAfterKey({ key: event.key, share: shown, limits });
    if (next === null) {
      return;
    }
    event.preventDefault();
    store.set(next);
    store.save();
  }

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    const pane = paneRef.current;
    const room = measureRoom({ divider: dividerRef.current, pane });
    if (event.button !== 0 || pane === null || room === null) {
      return;
    }
    // No text selection and no scroll start under the pointer while it drags.
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const dividerBox = event.currentTarget.getBoundingClientRect();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startShare: shown,
      middleX: dividerBox.left + dividerBox.width / 2,
      startPaneWidthPx: pane.getBoundingClientRect().width,
      roomPx: room,
      limits: shareLimitsOf(room),
    };
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) {
      return;
    }
    store.set(
      shareOfPaneWidth({
        paneWidthPx: drag.startPaneWidthPx - (event.clientX - drag.startX),
        roomPx: drag.roomPx,
        limits: drag.limits,
      })
    );
  }

  function handlePointerEnd(event: PointerEvent<HTMLDivElement>) {
    const drag = dragRef.current;
    if (drag === null || drag.pointerId !== event.pointerId) {
      return;
    }
    dragRef.current = null;
    if (
      event.type === "pointerup" &&
      Math.abs(event.clientX - drag.startX) <= DIVIDER_CLICK_SLOP_PX
    ) {
      store.set(
        shareAfterClick({
          clientX: drag.startX,
          middleX: drag.middleX,
          share: drag.startShare,
          limits: drag.limits,
        })
      );
    }
    store.save();
  }

  return {
    dividerRef,
    share: shown,
    limits,
    handleKeyDown,
    handlePointerDown,
    handlePointerMove,
    handlePointerEnd,
  };
}
