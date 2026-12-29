// @vitest-environment jsdom
import { act, Suspense, use, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import type { PackageShape } from "@meeplewall/renderer/types";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { FORCED_COLORS_QUERY } from "@/lib/display/forced-colors";
import type { BoxFront, GameBoxView } from "@/lib/game/game-view";
import { COVERS_WAIT_MS } from "@/lib/live/covers-wait";
import { stubEventSource } from "@/lib/testing/fake-event-source";
import { BoxViewStore } from "./BoxViewStore";

const { refresh, router } = vi.hoisted(() => {
  const refresh = vi.fn();
  return { refresh, router: { refresh } };
});

// The same router on every render, as Next's is.
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const { BoxViewStoreContext, useCoverWait, useGameBoxViewer, useSceneStyle } =
  await import("./GameBoxViewer.hooks");
const {
  BOX_SCENE_TOKEN,
  COVER_POLL_INTERVAL_MS,
  COVER_WAIT_MS,
  DARK_SCHEME_QUERY,
  TITLE_CARD_FONT_TOKEN,
} = await import("./GameBoxViewer.constants");

const CARD_TOKENS = {
  background: "--ds-shelf-wishlist",
  ink: "--ds-on-shelf-wishlist",
};

let container: HTMLDivElement;
let root: Root;
let schemeQuery: EventTarget;
let latestStyle: ReturnType<typeof useSceneStyle> | undefined;
let latestWaitEnded: boolean | undefined;
let latestViewer: ReturnType<typeof useGameBoxViewer> | undefined;

function StyleProbe() {
  latestStyle = useSceneStyle({ cardTokens: CARD_TOKENS });
  return null;
}

function NotifyingStyleProbe({
  onSchemeChange,
}: {
  onSchemeChange: () => void;
}) {
  latestStyle = useSceneStyle({ cardTokens: CARD_TOKENS, onSchemeChange });
  return null;
}

const PLAIN_BOX: PackageShape = { kind: "box" };

function WaitProbe({
  front,
  shape = PLAIN_BOX,
}: {
  front: BoxFront;
  shape?: PackageShape;
}) {
  latestWaitEnded = useCoverWait({ bggId: 13, front, shape });
  return null;
}

let suspendRoute: ((route: Promise<void>) => void) | undefined;

/** Stands in for the route a refresh renders: it suspends while the promise it is given waits. */
function RouteProbe() {
  const [route, setRoute] = useState<Promise<void> | null>(null);
  suspendRoute = setRoute;
  if (route !== null) {
    use(route);
  }
  return null;
}

const SIZED_BOX: GameBoxView = {
  shape: { kind: "box" },
  size: { width: 221, height: 296, depth: 70 },
  sizeEstimated: false,
  front: { kind: "card" },
  frontAspect: 296 / 221,
  sideColor: "#aa3322",
  edgeColor: "#221100",
};

const POUCH: PackageShape = {
  kind: "pouch",
  cutout: "https://cdn.example.com/cut.webp",
  outline: {
    aspect: 0.6,
    points: [
      [0.1, 0],
      [0.9, 0],
      [1, 1],
    ],
  },
};

function ViewerProbe({ box }: { box: GameBoxView }) {
  latestViewer = useGameBoxViewer({
    bggId: 13,
    box,
    name: "CATAN",
    year: 1995,
    // The shelf whose card tokens the tests set.
    cardShelf: "wishlist",
    focusClassName: "focus",
  });
  return null;
}

function renderViewerProbe(box: GameBoxView = SIZED_BOX) {
  // A weak device keeps the view flat, so nothing loads three.js.
  const store = new BoxViewStore({
    storage: () => null,
    inspectDevice: () => ({ webgl: true, weak: true }),
  });
  act(() =>
    root.render(
      <BoxViewStoreContext value={store}>
        <ViewerProbe box={box} />
      </BoxViewStoreContext>
    )
  );
}

function setVisibility(state: DocumentVisibilityState) {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  document.dispatchEvent(new Event("visibilitychange"));
}

function setTokens(values: Record<string, string>) {
  for (const [token, value] of Object.entries(values)) {
    document.documentElement.style.setProperty(token, value);
  }
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  schemeQuery = new EventTarget();
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => {
      expect([DARK_SCHEME_QUERY, FORCED_COLORS_QUERY]).toContain(query);
      return query === DARK_SCHEME_QUERY ? schemeQuery : new EventTarget();
    })
  );
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  document.documentElement.removeAttribute("style");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
  refresh.mockReset();
  latestStyle = undefined;
  latestWaitEnded = undefined;
  latestViewer = undefined;
  suspendRoute = undefined;
});

const LIGHT = {
  [BOX_SCENE_TOKEN]: "#fff1ec",
  [CARD_TOKENS.background]: "#ffd36b",
  [CARD_TOKENS.ink]: "#2a2633",
  [TITLE_CARD_FONT_TOKEN]: "Comfortaa, sans-serif",
};

describe("useSceneStyle", () => {
  it("reads the box scene, the card's colours and the title card font from the root", () => {
    setTokens(LIGHT);

    act(() => root.render(<StyleProbe />));

    expect(latestStyle).toEqual({
      background: "#fff1ec",
      card: { background: "#ffd36b", ink: "#2a2633" },
      font: "Comfortaa, sans-serif",
    });
  });

  it("reads them again when the colour scheme changes", () => {
    setTokens(LIGHT);
    act(() => root.render(<StyleProbe />));

    setTokens({ [BOX_SCENE_TOKEN]: "#241c22", [CARD_TOKENS.ink]: "#19161f" });
    act(() => {
      schemeQuery.dispatchEvent(new Event("change"));
    });

    expect(latestStyle).toEqual({
      background: "#241c22",
      card: { background: "#ffd36b", ink: "#19161f" },
      font: "Comfortaa, sans-serif",
    });
  });

  it("tells the caller of a scheme change before React re-renders for it", () => {
    setTokens(LIGHT);
    const seen: (string | undefined)[] = [];
    function handleSchemeChange() {
      seen.push(latestStyle?.background);
    }
    act(() =>
      root.render(<NotifyingStyleProbe onSchemeChange={handleSchemeChange} />)
    );

    setTokens({ [BOX_SCENE_TOKEN]: "#241c22" });
    act(() => {
      schemeQuery.dispatchEvent(new Event("change"));
    });

    expect(seen).toEqual(["#fff1ec"]);
    expect(latestStyle?.background).toBe("#241c22");
  });

  it("reads a font stack that spans lines as one line", () => {
    setTokens({
      ...LIGHT,
      [TITLE_CARD_FONT_TOKEN]:
        '"Comfortaa",\n    "Comfortaa", system-ui, sans-serif',
    });

    act(() => root.render(<StyleProbe />));

    expect(latestStyle?.font).toBe(
      '"Comfortaa", "Comfortaa", system-ui, sans-serif'
    );
  });

  it("is null while any token is unset", () => {
    setTokens({ [BOX_SCENE_TOKEN]: "#fff1ec" });

    act(() => root.render(<StyleProbe />));

    expect(latestStyle).toBeNull();
  });
});

describe("useGameBoxViewer", () => {
  it("gives the renderer the title card font the stylesheet resolves", () => {
    setTokens(LIGHT);

    renderViewerProbe();

    expect(latestViewer?.options.titleCardFont).toBe("Comfortaa, sans-serif");
  });

  it("leaves the title card font unset while the stylesheet's tokens are, so the renderer's own applies", () => {
    setTokens({ [BOX_SCENE_TOKEN]: "#fff1ec" });

    renderViewerProbe();

    expect(latestViewer?.options).toBeDefined();
    expect(latestViewer?.options.titleCardFont).toBeUndefined();
  });
});

describe("useCoverWait", () => {
  it("re-renders the route every 10 seconds while the cover is pending, and stops after 2 minutes", () => {
    vi.useFakeTimers();
    act(() => root.render(<WaitProbe front={{ kind: "pending" }} />));

    act(() => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS - 1);
    });
    expect(refresh).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(latestWaitEnded).toBe(false);

    // The last check is 10 seconds before the 2 minutes are up, when the card takes over.
    const checks = COVER_WAIT_MS / COVER_POLL_INTERVAL_MS - 1;
    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS - COVER_POLL_INTERVAL_MS - 1);
    });
    expect(refresh).toHaveBeenCalledTimes(checks);
    expect(latestWaitEnded).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(latestWaitEnded).toBe(true);

    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS);
    });
    expect(refresh).toHaveBeenCalledTimes(checks);
  });

  it("re-renders the route at once when the stream says the cover is there, and asks on no timer while it delivers", async () => {
    vi.useFakeTimers();
    const { opened } = stubEventSource();
    act(() => root.render(<WaitProbe front={{ kind: "pending" }} />));
    expect(opened.map((source) => source.url)).toEqual([
      "/api/cover/13/events",
    ]);

    await opened[0]?.send({ event: "status", status: { pending: true } });
    act(() => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS * 2);
    });
    expect(refresh).not.toHaveBeenCalled();

    await opened[0]?.send({ event: "status", status: { pending: false } });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("follows the stream past the 2 minutes the title card takes, for 10 in all, and again when the tab shows", async () => {
    vi.useFakeTimers();
    const { opened } = stubEventSource();
    act(() => root.render(<WaitProbe front={{ kind: "pending" }} />));

    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS);
    });
    expect(latestWaitEnded).toBe(true);
    expect(opened.at(-1)?.isClosed).toBe(false);
    act(() => {
      vi.advanceTimersByTime(COVERS_WAIT_MS - COVER_WAIT_MS);
    });
    expect(opened.at(-1)?.isClosed).toBe(true);
    refresh.mockClear();

    act(() => setVisibility("visible"));
    expect(opened.at(-1)?.isClosed).toBe(false);
    await opened.at(-1)?.send({ event: "status", status: { pending: false } });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("checks once more when the page rendered just before the stored cover reached it", async () => {
    vi.useFakeTimers();
    const { opened } = stubEventSource();
    act(() => root.render(<WaitProbe front={{ kind: "pending" }} />));
    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS);
    });
    refresh.mockClear();

    await opened.at(-1)?.send({ event: "status", status: { pending: false } });
    expect(refresh).toHaveBeenCalledTimes(1);
    act(() => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS);
    });
    expect(refresh).toHaveBeenCalledTimes(2);
    act(() => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS * 3);
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("stops asking once the cover has arrived", () => {
    vi.useFakeTimers();
    act(() => root.render(<WaitProbe front={{ kind: "pending" }} />));
    act(() => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS);
    });

    act(() =>
      root.render(
        <WaitProbe
          front={{
            kind: "cover",
            url: "https://cdn/c.webp",
            aspect: 1,
            srcSet: undefined,
          }}
        />
      )
    );
    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS);
    });

    expect(refresh).toHaveBeenCalledTimes(1);
    expect(latestWaitEnded).toBe(false);
  });

  it("skips the checks due while the tab is hidden, and checks once when it shows again", () => {
    vi.useFakeTimers();
    act(() => root.render(<WaitProbe front={{ kind: "pending" }} />));
    act(() => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS);
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    act(() => setVisibility("hidden"));
    act(() => {
      vi.advanceTimersByTime(3 * COVER_POLL_INTERVAL_MS);
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    act(() => setVisibility("visible"));
    expect(refresh).toHaveBeenCalledTimes(2);

    act(() => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS);
    });
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("checks nothing extra when the tab shows again with no check skipped", () => {
    vi.useFakeTimers();
    act(() => root.render(<WaitProbe front={{ kind: "pending" }} />));

    act(() => setVisibility("hidden"));
    act(() => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS - 1);
    });
    act(() => setVisibility("visible"));
    expect(refresh).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("ends the wait 2 minutes after it began, hidden or not, and checks once when a tab hidden past it shows again", () => {
    vi.useFakeTimers();
    act(() => root.render(<WaitProbe front={{ kind: "pending" }} />));
    act(() => setVisibility("hidden"));

    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS - 1);
    });
    expect(latestWaitEnded).toBe(false);
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(latestWaitEnded).toBe(true);
    expect(refresh).not.toHaveBeenCalled();

    act(() => setVisibility("visible"));
    expect(refresh).toHaveBeenCalledTimes(1);

    act(() => setVisibility("hidden"));
    act(() => setVisibility("visible"));
    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("checks once when the tab shows again after it was hidden past the last check", () => {
    vi.useFakeTimers();
    act(() => root.render(<WaitProbe front={{ kind: "pending" }} />));
    const checks = COVER_WAIT_MS / COVER_POLL_INTERVAL_MS - 1;
    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS - COVER_POLL_INTERVAL_MS / 2);
    });
    expect(refresh).toHaveBeenCalledTimes(checks);

    act(() => setVisibility("hidden"));
    act(() => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS / 2);
    });
    expect(latestWaitEnded).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(checks);

    act(() => setVisibility("visible"));
    expect(refresh).toHaveBeenCalledTimes(checks + 1);
  });

  it("skips a check while the last refresh is still rendering, so refreshes never overlap", async () => {
    vi.useFakeTimers();
    let finishRoute = () => {};
    refresh.mockImplementation(() => {
      suspendRoute?.(
        new Promise<void>((resolve) => {
          finishRoute = resolve;
        })
      );
    });
    act(() =>
      root.render(
        <>
          <WaitProbe front={{ kind: "pending" }} />
          <Suspense fallback={null}>
            <RouteProbe />
          </Suspense>
        </>
      )
    );

    await act(async () => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS);
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(2 * COVER_POLL_INTERVAL_MS);
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishRoute();
    });
    await act(async () => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS);
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("runs a check the hidden tab skipped once the refresh still rendering when it shows has ended", async () => {
    vi.useFakeTimers();
    let finishRoute = () => {};
    refresh.mockImplementation(() => {
      suspendRoute?.(
        new Promise<void>((resolve) => {
          finishRoute = resolve;
        })
      );
    });
    act(() =>
      root.render(
        <>
          <WaitProbe front={{ kind: "pending" }} />
          <Suspense fallback={null}>
            <RouteProbe />
          </Suspense>
        </>
      )
    );
    await act(async () => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS);
    });
    await act(async () => setVisibility("hidden"));
    await act(async () => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS);
    });

    await act(async () => setVisibility("visible"));
    expect(refresh).toHaveBeenCalledTimes(1);

    await act(async () => {
      finishRoute();
    });
    expect(refresh).toHaveBeenCalledTimes(2);

    // The owed check is paid: the end of its own refresh starts no other.
    await act(async () => {
      finishRoute();
    });
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("checks nothing after the wait ends when the cover arrived while the tab was hidden", () => {
    vi.useFakeTimers();
    act(() => root.render(<WaitProbe front={{ kind: "pending" }} />));
    act(() => setVisibility("hidden"));
    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS);
    });

    act(() =>
      root.render(
        <WaitProbe
          front={{
            kind: "cover",
            url: "https://cdn/c.webp",
            aspect: 1,
            srcSet: undefined,
          }}
        />
      )
    );
    act(() => setVisibility("visible"));

    expect(refresh).not.toHaveBeenCalled();
  });

  it("never waits for a pouch's cover, since a pouch prints its cutout", () => {
    vi.useFakeTimers();
    act(() =>
      root.render(<WaitProbe front={{ kind: "pending" }} shape={POUCH} />)
    );

    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS);
    });

    expect(refresh).not.toHaveBeenCalled();
  });

  it("waits for a pending box cover from the viewer, and never for a pouch's", () => {
    vi.useFakeTimers();
    renderViewerProbe({ ...SIZED_BOX, front: { kind: "pending" } });
    act(() => {
      vi.advanceTimersByTime(COVER_POLL_INTERVAL_MS);
    });
    expect(refresh).toHaveBeenCalledTimes(1);

    act(() => root.unmount());
    root = createRoot(container);
    refresh.mockReset();
    renderViewerProbe({
      ...SIZED_BOX,
      shape: POUCH,
      front: { kind: "pending" },
      frontAspect: 0.6,
    });
    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS);
    });

    expect(refresh).not.toHaveBeenCalled();
  });

  it("never asks for a cover already there, or when BGG has no image", () => {
    vi.useFakeTimers();
    act(() => root.render(<WaitProbe front={{ kind: "card" }} />));

    act(() => {
      vi.advanceTimersByTime(COVER_WAIT_MS);
    });

    expect(refresh).not.toHaveBeenCalled();
  });
});
