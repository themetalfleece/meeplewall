// @vitest-environment jsdom
import { act } from "react";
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

const scripts = vi.hoisted(() => {
  const rendered: unknown[] = [];
  return { rendered };
});
vi.mock("next/script", () => ({
  default: (props: unknown) => {
    scripts.rendered.push(props);
    return null;
  },
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

const SCRIPT_URL = "https://umami.example.com/script.js";
const WEBSITE_ID = "8d3f1c2e-5b7a-4c9d-a1e2-3f4b5c6d7e8f";

// The tracking module keeps its queue for the page's lifetime, so each test loads it afresh.
let Analytics: typeof import("./Analytics.component").Analytics;
let openPageViewQueue: typeof import("./PageViewTracker.tracking").openPageViewQueue;
let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(async () => {
  vi.resetModules();
  Analytics = (await import("./Analytics.component")).Analytics;
  openPageViewQueue = (await import("./PageViewTracker.tracking"))
    .openPageViewQueue;
  scripts.rendered.length = 0;
  container = document.createElement("div");
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  vi.unstubAllEnvs();
  Reflect.deleteProperty(window, "umami");
});

function render(): void {
  act(() => root.render(<Analytics siteHostname="meeplewall.com" />));
}

describe("Analytics", () => {
  it.each([
    [undefined, undefined],
    [SCRIPT_URL, undefined],
    [undefined, WEBSITE_ID],
  ])(
    "renders no script and sends no view without both of its variables (%j, %j)",
    (scriptUrl, websiteId) => {
      vi.stubEnv("NEXT_PUBLIC_UMAMI_SCRIPT_URL", scriptUrl);
      vi.stubEnv("NEXT_PUBLIC_UMAMI_WEBSITE_ID", websiteId);
      const track = vi.fn().mockResolvedValue(undefined);
      Reflect.set(window, "umami", { track });

      render();

      expect(scripts.rendered).toEqual([]);
      expect(track).not.toHaveBeenCalled();
      expect(container.innerHTML).toBe("");
    }
  );

  it("loads Umami's tracker after hydration, counting nothing by itself, with no query, on the site's host alone and never under Do Not Track", () => {
    vi.stubEnv("NEXT_PUBLIC_UMAMI_SCRIPT_URL", SCRIPT_URL);
    vi.stubEnv("NEXT_PUBLIC_UMAMI_WEBSITE_ID", WEBSITE_ID);

    render();

    expect(scripts.rendered).toEqual([
      {
        src: SCRIPT_URL,
        strategy: "afterInteractive",
        "data-website-id": WEBSITE_ID,
        "data-auto-track": "false",
        "data-exclude-search": "true",
        "data-domains": "meeplewall.com",
        "data-do-not-track": "true",
        onReady: openPageViewQueue,
      },
    ]);
    expect(container.innerHTML).toBe("");
  });

  it("sends the route's view through the tracker once it is there", () => {
    vi.stubEnv("NEXT_PUBLIC_UMAMI_SCRIPT_URL", SCRIPT_URL);
    vi.stubEnv("NEXT_PUBLIC_UMAMI_WEBSITE_ID", WEBSITE_ID);
    const track = vi.fn().mockResolvedValue(undefined);
    Reflect.set(window, "umami", { track });

    render();

    expect(track).toHaveBeenCalledOnce();
  });
});
