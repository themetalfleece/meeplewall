// @vitest-environment jsdom

import { act, StrictMode, Suspense, use, useCallback, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getByRole } from "@testing-library/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { logError } = vi.hoisted(() => ({ logError: vi.fn() }));
vi.mock("@/lib/errors/logger.client", () => ({ logError }));

const { ErrorPage } = await import("./ErrorPage.component");
const { GameOpeningContext } = await import(
  "@/components/CollectionSplit/CollectionSplit.hooks"
);
const { GameOpening } = await import(
  "@/components/CollectionSplit/GameOpening"
);
const { RetryStatus } = await import(
  "@/components/RetryStatus/RetryStatus.component"
);

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

function serverError(digest: string): Error {
  return Object.assign(new Error("render failed"), { digest });
}

function renderPage({
  error,
  retry = vi.fn(),
  frame = "page",
}: {
  error: unknown;
  retry?: () => void;
  frame?: "page" | "pane";
}) {
  act(() => {
    root.render(
      <RetryStatus>
        <ErrorPage
          error={error}
          retry={retry}
          frame={frame}
          segment="root"
          title="Something went wrong"
          text="This page could not be shown."
          link={<a href="/">Back to the home page</a>}
        />
      </RetryStatus>
    );
  });
}

/** The pane's error page, inside the `main` the collection's layout keeps. */
function renderPaneError({
  error = serverError("abc"),
  opening,
  sheetHeight,
}: {
  error?: unknown;
  opening: InstanceType<typeof GameOpening>;
  sheetHeight?: string | undefined;
}) {
  act(() => {
    root.render(
      <RetryStatus>
        <GameOpeningContext value={opening}>
          <main id="main-content" tabIndex={-1}>
            <div data-game-pane="" data-sheet-height={sheetHeight}>
              <ErrorPage
                error={error}
                retry={vi.fn()}
                frame="pane"
                segment="collection-game"
                title="This game could not be shown"
                link={null}
              />
            </div>
          </main>
        </GameOpeningContext>
      </RetryStatus>
    );
  });
}

/** An opening of `source`, from `focused`, which this sets apart from the page. */
function openingFrom({
  source,
  focused,
}: {
  source: "load" | "view" | "history";
  focused: Element | null;
}): InstanceType<typeof GameOpening> {
  const opening = new GameOpening();
  opening.record({ source, focused });

  return opening;
}

/** A button on the page outside the pane, shown and focused. */
function focusedOutside(): HTMLElement {
  const outside = document.createElement("button");
  document.body.append(outside);
  outside.focus();

  return outside;
}

function showEverything() {
  // jsdom lays nothing out: every element counts as shown.
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(() =>
    Object.assign([new DOMRect(0, 0, 1, 1)], { item: () => null })
  );
}

function tryAgainButton(): HTMLElement {
  return getByRole(container, "button", { name: "Try again" });
}

/** What the live region above the boundary says. */
function statusLine(): string | null {
  return container.querySelector('[role="status"]')?.textContent ?? null;
}

/** The error page's own line under Try again, which shows the retry without saying it. */
function shownStatusLine(): Element | null {
  return tryAgainButton().closest("div")?.nextElementSibling ?? null;
}

function Fetched({ request }: { request: Promise<void> }) {
  use(request);

  return null;
}

/**
 * The page under a boundary whose children suspend once `retry` asks for them, as the router's
 * refresh does while it fetches the segment again, until `request` settles.
 */
function SuspendingSegment({
  request,
  retry,
}: {
  request: Promise<void>;
  retry: () => void;
}) {
  const [requested, setRequested] = useState<Promise<void> | null>(null);
  // One error for the boundary's life: a new one would be a retry that failed again.
  const [error] = useState(() => serverError("abc"));
  const handleRetry = useCallback(() => {
    retry();
    setRequested(request);
  }, [request, retry]);

  return (
    <Suspense fallback={<p>Loading the segment</p>}>
      {requested !== null && <Fetched request={requested} />}
      <ErrorPage
        error={error}
        retry={handleRetry}
        frame="page"
        segment="root"
        title="Something went wrong"
        text="This page could not be shown."
        link={<a href="/">Back to the home page</a>}
      />
    </Suspense>
  );
}

/** The page's error page, which a retry swaps for the page fetched again, with its own `main`. */
function RetriedPage() {
  const [isRetried, setIsRetried] = useState(false);
  const handleRetry = useCallback(() => {
    setIsRetried(true);
  }, []);
  if (isRetried) {
    return (
      <main id="main-content" tabIndex={-1}>
        The page, fetched again
      </main>
    );
  }

  return (
    <ErrorPage
      error={serverError("abc")}
      retry={handleRetry}
      frame="page"
      segment="root"
      title="Something went wrong"
      text="This page could not be shown."
      link={<a href="/">Back to the home page</a>}
    />
  );
}

function renderWithSuspendingRetry() {
  let resolve: () => void = () => undefined;
  const request = new Promise<void>((settle) => {
    resolve = settle;
  });
  const retry = vi.fn();
  act(() => {
    root.render(
      <RetryStatus>
        <SuspendingSegment request={request} retry={retry} />
      </RetryStatus>
    );
  });

  return { retry, resolve: () => resolve() };
}

describe("ErrorPage", () => {
  it("says what happened, offers Try again and the way on, and carries one noindex", () => {
    renderPage({ error: serverError("abc") });

    expect(getByRole(container, "heading", { level: 1 }).textContent).toBe(
      "Something went wrong"
    );
    expect(container.querySelector("p")?.textContent).toBe(
      "This page could not be shown."
    );
    expect(tryAgainButton().getAttribute("aria-disabled")).toBeNull();
    expect(
      getByRole(container, "link", {
        name: "Back to the home page",
      }).getAttribute("href")
    ).toBe("/");
    const robots = document.head.querySelectorAll('meta[name="robots"]');
    expect(robots).toHaveLength(1);
    expect(robots[0]?.getAttribute("content")).toBe("noindex");
    expect(statusLine()).toBe("");
  });

  it("stands as the page's main on a page, and as a section named by its heading in the pane", () => {
    renderPage({ error: serverError("abc") });
    const main = container.querySelector("main");

    expect(main?.getAttribute("tabindex")).toBe("-1");
    expect(main?.contains(getByRole(container, "heading"))).toBe(true);
    expect(
      getByRole(container, "heading").hasAttribute("data-pane-title")
    ).toBe(false);

    renderPage({ error: serverError("abc"), frame: "pane" });

    expect(container.querySelector("main")).toBeNull();
    const region = getByRole(container, "region", {
      name: "Something went wrong",
    });
    expect(region.tagName).toBe("SECTION");
    expect(
      getByRole(container, "heading").hasAttribute("data-pane-title")
    ).toBe(true);
  });

  it("moves focus to its heading when it shows", () => {
    renderPage({ error: serverError("abc") });

    expect(document.activeElement).toBe(getByRole(container, "heading"));
  });

  it("in a collection's pane, leaves focus the visitor put outside the pane where it is", () => {
    showEverything();
    const entry = document.createElement("a");
    document.body.append(entry);
    const outside = focusedOutside();

    renderPaneError({
      opening: openingFrom({ source: "view", focused: entry }),
    });

    expect(document.activeElement).toBe(outside);
    outside.remove();
    entry.remove();
  });

  it("in a collection's pane, takes focus still on the entry that opened the game", () => {
    showEverything();
    const entry = focusedOutside();

    renderPaneError({
      opening: openingFrom({ source: "view", focused: entry }),
    });

    expect(document.activeElement).toBe(getByRole(container, "heading"));
    entry.remove();
  });

  it("in a collection's pane loaded at its address, leaves focus where the page put it", () => {
    showEverything();
    const outside = focusedOutside();

    renderPaneError({
      opening: openingFrom({ source: "load", focused: outside }),
    });

    expect(document.activeElement).toBe(outside);
    outside.remove();
  });

  it("in a collection's phone sheet, after Back or Forward, takes focus the sheet covers, and leaves it after a link", () => {
    showEverything();
    vi.stubGlobal(
      "matchMedia",
      vi.fn(() => ({
        matches: true,
        addEventListener: () => undefined,
        removeEventListener: () => undefined,
      }))
    );
    const entry = document.createElement("a");
    document.body.append(entry);
    const covered = focusedOutside();
    // Below the 40% of the window the sheet, 60% tall, leaves above it.
    vi.spyOn(covered, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, window.innerHeight - 20, 10, 10)
    );

    renderPaneError({
      opening: openingFrom({ source: "view", focused: entry }),
      sheetHeight: "60",
    });

    expect(document.activeElement).toBe(covered);

    act(() => {
      root.render(null);
    });
    covered.focus();
    renderPaneError({
      opening: openingFrom({ source: "history", focused: covered }),
      sheetHeight: "60",
    });

    expect(document.activeElement).toBe(getByRole(container, "heading"));
    covered.remove();
    entry.remove();
    vi.unstubAllGlobals();
  });

  it("in a collection's pane, takes focus left on the page without scrolling", () => {
    const focus = vi.spyOn(HTMLElement.prototype, "focus");

    renderPaneError({
      opening: openingFrom({ source: "view", focused: null }),
    });

    expect(document.activeElement).toBe(getByRole(container, "heading"));
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it("in a collection's pane loaded at its address, moves focus back to its heading when a retry fails again", () => {
    showEverything();
    const opening = openingFrom({ source: "load", focused: null });
    renderPaneError({ opening });
    tryAgainButton().focus();

    renderPaneError({ opening, error: serverError("def") });

    expect(document.activeElement).toBe(getByRole(container, "heading"));
  });

  it("moves focus back to its heading when a new error arrives, and not for the same one", () => {
    const error = serverError("abc");
    renderPage({ error });
    tryAgainButton().focus();

    renderPage({ error });

    expect(document.activeElement).toBe(tryAgainButton());

    renderPage({ error: serverError("def") });

    expect(document.activeElement).toBe(getByRole(container, "heading"));
  });

  it("runs retry in a transition, keeping the page shown and focus on Try again, now disabled, and says it is trying again until something else shows, for ten seconds at most", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    try {
      const { retry, resolve } = renderWithSuspendingRetry();
      tryAgainButton().focus();

      await act(async () => {
        tryAgainButton().click();
      });

      expect(retry).toHaveBeenCalledTimes(1);
      // Outside a transition the suspended fetch would put the fallback in the page's place.
      expect(container.textContent).not.toContain("Loading the segment");
      expect(tryAgainButton().getAttribute("aria-disabled")).toBe("true");
      // The page's own `main` goes with the error page, so focus waits on Try again.
      expect(document.activeElement).toBe(tryAgainButton());
      expect(statusLine()).toBe("Trying again…");
      expect(shownStatusLine()?.textContent).toBe("Trying again…");
      expect(shownStatusLine()?.getAttribute("role")).toBeNull();

      await act(async () => {
        tryAgainButton().click();
      });

      expect(retry).toHaveBeenCalledTimes(1);

      // The fetch has settled, but the error page still shows: neither new content nor a new error.
      await act(async () => {
        resolve();
      });

      expect(tryAgainButton().getAttribute("aria-disabled")).toBe("true");
      expect(statusLine()).toBe("Trying again…");

      await act(async () => {
        vi.advanceTimersByTime(9999);
      });

      expect(statusLine()).toBe("Trying again…");

      await act(async () => {
        vi.advanceTimersByTime(1);
      });

      expect(statusLine()).toBe("");
      expect(tryAgainButton().getAttribute("aria-disabled")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("ends the retry when it fails again, holding the line a second from the press", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    try {
      showEverything();
      const opening = openingFrom({ source: "load", focused: null });
      renderPaneError({ opening });

      await act(async () => {
        tryAgainButton().click();
      });
      renderPaneError({ opening, error: serverError("def") });

      expect(document.activeElement).toBe(getByRole(container, "heading"));
      expect(statusLine()).toBe("Trying again…");

      await act(async () => {
        vi.advanceTimersByTime(1000);
      });

      expect(statusLine()).toBe("");
      expect(tryAgainButton().getAttribute("aria-disabled")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("in a collection's pane, moves focus without scrolling to the layout's main, which the boundary's re-render keeps, as a retry starts", async () => {
    showEverything();
    renderPaneError({
      opening: openingFrom({ source: "load", focused: null }),
    });
    tryAgainButton().focus();
    const focus = vi.spyOn(HTMLElement.prototype, "focus");

    await act(async () => {
      tryAgainButton().click();
    });

    const main = getByRole(container, "main");
    expect(document.activeElement).toBe(main);
    expect(focus.mock.contexts.at(-1)).toBe(main);
    expect(focus).toHaveBeenLastCalledWith({ preventScroll: true });
  });

  it("in a collection's pane opened from the view, takes focus back from the layout's main when the retry fails again", async () => {
    showEverything();
    const opening = openingFrom({ source: "view", focused: null });
    renderPaneError({ opening });

    await act(async () => {
      tryAgainButton().click();
    });

    expect(document.activeElement).toBe(getByRole(container, "main"));

    renderPaneError({ opening, error: serverError("def") });

    expect(document.activeElement).toBe(getByRole(container, "heading"));
  });

  it("on a page, moves focus once, to the main the retried segment brings in, when the error page has gone, and ends the retry once that main shows", async () => {
    act(() => {
      root.render(
        <RetryStatus>
          <RetriedPage />
        </RetryStatus>
      );
    });
    tryAgainButton().focus();
    const focused: string[] = [];
    function recordFocus(event: FocusEvent) {
      if (event.target instanceof HTMLElement) {
        focused.push(event.target.textContent ?? "");
      }
    }
    document.addEventListener("focusin", recordFocus);

    await act(async () => {
      tryAgainButton().click();
    });
    document.removeEventListener("focusin", recordFocus);

    const main = getByRole(container, "main");
    expect(main.textContent).toBe("The page, fetched again");
    expect(document.activeElement).toBe(main);
    // Focus moved once, never to the error page's own `main`, which went with it.
    expect(focused).toEqual(["The page, fetched again"]);
    expect(statusLine()).toBe("Trying again…");

    // The retried page shows nothing still busy, so the line ends once its second is up.
    await act(async () => {
      await new Promise((resolve) => {
        setTimeout(resolve, 1000);
      });
    });

    expect(statusLine()).toBe("");
  });

  it("logs the error once, with its digest and the boundary, even under Strict Mode", () => {
    const error = serverError("abc");
    act(() => {
      root.render(
        <StrictMode>
          <RetryStatus>
            <ErrorPage
              error={error}
              retry={vi.fn()}
              frame="pane"
              segment="collection-game"
              title="This game could not be shown"
              link={null}
            />
          </RetryStatus>
        </StrictMode>
      );
    });

    expect(logError).toHaveBeenCalledTimes(1);
    expect(logError).toHaveBeenCalledWith({
      message: "Page failed to render",
      error,
      fields: { segment: "collection-game", digest: "abc" },
    });

    renderPage({ error: "thrown text" });

    expect(logError).toHaveBeenCalledTimes(2);
    expect(logError).toHaveBeenLastCalledWith({
      message: "Page failed to render",
      error: "thrown text",
      fields: { segment: "root", digest: null },
    });
  });
});
