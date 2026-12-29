// @vitest-environment jsdom
import { act, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  MAX_QUEUED_PAGE_VIEWS,
  NOT_FOUND_ROUTE,
} from "./PageViewTracker.constants";
import type { UmamiPayload } from "./PageViewTracker.tracking";

const navigation = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({
  usePathname: () => navigation.pathname,
}));

/** The payload Umami's tracker would build for the page as it stands, coming from `referrer`. */
function trackerPayload(referrer: string): UmamiPayload {
  return {
    website: "8d3f1c2e-5b7a-4c9d-a1e2-3f4b5c6d7e8f",
    hostname: window.location.hostname,
    screen: "1920x1080",
    language: "en-GB",
    title: document.title,
    url: window.location.href,
    referrer,
  };
}

/**
 * Stands in for `window.umami`, keeping each payload it would have sent. Umami gives a referrer
 * from this site as a bare path.
 */
function installTracker(referrer = ""): UmamiPayload[] {
  const sent: UmamiPayload[] = [];
  const track = vi.fn(
    async (build: (payload: UmamiPayload) => UmamiPayload) => {
      sent.push(build(trackerPayload(referrer)));
    }
  );
  Reflect.set(window, "umami", { track });

  return sent;
}

// The module keeps its queue and marks for the page's lifetime, so each test loads it afresh.
type Tracking = typeof import("./PageViewTracker.tracking");
type Components = {
  PageViewTracker: typeof import("./PageViewTracker.component").PageViewTracker;
  RouteNotFoundTracker: typeof import("./RouteNotFoundTracker.component").RouteNotFoundTracker;
};

let tracking: Tracking;
let components: Components;
let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(async () => {
  vi.resetModules();
  tracking = await import("./PageViewTracker.tracking");
  components = {
    PageViewTracker: (await import("./PageViewTracker.component"))
      .PageViewTracker,
    RouteNotFoundTracker: (await import("./RouteNotFoundTracker.component"))
      .RouteNotFoundTracker,
  };
  navigation.pathname = "/";
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  document.body.replaceChildren();
  Reflect.deleteProperty(window, "umami");
  window.history.replaceState(null, "", "/");
});

/** Renders the tracker at `pathname`, after a not-found page when `isNotFound`. */
function renderAt({
  pathname,
  isNotFound = false,
  isStrict = false,
}: {
  pathname: string;
  isNotFound?: boolean;
  isStrict?: boolean;
}): void {
  navigation.pathname = pathname;
  const { PageViewTracker, RouteNotFoundTracker } = components;
  const tree = (
    <>
      {isNotFound ? <RouteNotFoundTracker /> : null}
      <PageViewTracker />
    </>
  );
  act(() => root.render(isStrict ? <StrictMode>{tree}</StrictMode> : tree));
}

describe("usePageViewTracking", () => {
  it("sends one view for the first route, keeping what the tracker filled in", () => {
    const sent = installTracker();

    renderAt({ pathname: "/" });

    expect(sent).toEqual([
      expect.objectContaining({
        website: "8d3f1c2e-5b7a-4c9d-a1e2-3f4b5c6d7e8f",
        url: "/",
        screen: "1920x1080",
        language: "en-GB",
      }),
    ]);
  });

  it("sends one view per navigation, each with the previous view's path as its referrer", () => {
    const sent = installTracker();

    renderAt({ pathname: "/" });
    renderAt({ pathname: "/g/13-catan" });
    renderAt({ pathname: "/u/seed-user" });

    expect(sent.map((payload) => [payload.url, payload.referrer])).toEqual([
      ["/", ""],
      ["/g/13-catan", "/"],
      ["/u/seed-user", "/g/13-catan"],
    ]);
  });

  it("sends one view, not two, under Strict Mode's repeated effects", () => {
    const sent = installTracker();

    renderAt({ pathname: "/g/13-catan", isStrict: true });
    renderAt({ pathname: "/u/seed-user", isStrict: true });

    expect(sent.map((payload) => payload.url)).toEqual([
      "/g/13-catan",
      "/u/seed-user",
    ]);
  });

  it("sends the path without the page's query, and no view when only the query changes", () => {
    const sent = installTracker();
    window.history.replaceState(null, "", "/u/seed-user?username=seed-user");

    renderAt({ pathname: "/u/seed-user" });
    window.history.replaceState(null, "", "/u/seed-user?view=wall");
    renderAt({ pathname: "/u/seed-user" });

    expect(sent.map((payload) => payload.url)).toEqual(["/u/seed-user"]);
  });

  it("sends a not-found page's view as the fixed route, never the address it answered", () => {
    const sent = installTracker();

    renderAt({ pathname: "/u/someone@example.com", isNotFound: true });
    renderAt({ pathname: "/g/13-catan" });

    expect(sent.map((payload) => [payload.url, payload.referrer])).toEqual([
      [NOT_FOUND_ROUTE, ""],
      ["/g/13-catan", NOT_FOUND_ROUTE],
    ]);
  });

  it("sends the next page's own path when the not-found page left stays in the document, hidden", () => {
    const sent = installTracker();
    const leftPage = document.createElement("main");
    leftPage.innerHTML =
      '<h1>Not found</h1><span hidden data-route-not-found=""></span>';
    document.body.append(leftPage);
    renderAt({ pathname: "/no-such-page" });
    // The router keeps the page it left in a hidden Activity: its DOM stays, undisplayed.
    leftPage.style.setProperty("display", "none", "important");

    renderAt({ pathname: "/" });
    renderAt({ pathname: "/g/13-catan" });

    expect(sent.map((payload) => payload.url)).toEqual([
      NOT_FOUND_ROUTE,
      "/",
      "/g/13-catan",
    ]);
  });

  it("sends the site's name as every view's title, never the document's", () => {
    const sent = installTracker();
    document.title = "seed-user's collection | Meeplewall";

    renderAt({ pathname: "/u/seed-user" });

    expect(sent[0]?.title).toBe("Meeplewall");
    document.title = "";
  });

  it("sends a not-found page's view as the fixed route when its mark is in the server's HTML before its code has loaded", () => {
    const sent = installTracker();
    const serverHtml = document.createElement("main");
    serverHtml.innerHTML =
      '<h1>Not found</h1><span hidden data-route-not-found=""></span>';
    document.body.append(serverHtml);

    renderAt({ pathname: "/u/removed-user" });

    expect(sent.map((payload) => payload.url)).toEqual([NOT_FOUND_ROUTE]);
  });

  it("holds the views until the tracker has loaded, then sends them in order", () => {
    renderAt({ pathname: "/" });
    renderAt({ pathname: "/g/13-catan" });
    const sent = installTracker();

    expect(sent).toEqual([]);
    tracking.openPageViewQueue();

    expect(sent.map((payload) => payload.url)).toEqual(["/", "/g/13-catan"]);
    tracking.openPageViewQueue();
    expect(sent).toHaveLength(2);
  });

  it("holds at most the cap while the tracker never loads", () => {
    for (let index = 0; index < MAX_QUEUED_PAGE_VIEWS + 5; index += 1) {
      renderAt({ pathname: `/g/${index + 1}` });
    }
    const sent = installTracker();

    tracking.openPageViewQueue();

    expect(sent).toHaveLength(MAX_QUEUED_PAGE_VIEWS);
    expect(sent[0]?.url).toBe("/g/1");
  });

  it.each([
    ["/typed-address", ""],
    [
      "https://boardgamegeek.com/collection/user/seed-user",
      "https://boardgamegeek.com/collection/user/seed-user",
    ],
  ])(
    "sends a first view whose browser referrer is %j with the referrer %j",
    (referrer, expected) => {
      const sent = installTracker(referrer);

      renderAt({ pathname: "/" });

      expect(sent[0]?.referrer).toBe(expected);
    }
  );

  it("loses only the view a throwing tracker failed to send", () => {
    const track = vi
      .fn()
      .mockImplementationOnce(() => {
        throw new Error("tracker failed");
      })
      .mockResolvedValue(undefined);
    Reflect.set(window, "umami", { track });

    renderAt({ pathname: "/" });
    renderAt({ pathname: "/g/13-catan" });

    expect(track).toHaveBeenCalledTimes(2);
  });
});
