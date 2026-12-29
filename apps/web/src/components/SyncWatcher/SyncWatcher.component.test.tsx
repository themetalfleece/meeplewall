// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { TurnstileContext } from "@/components/Turnstile/Turnstile.hooks";
import {
  type CollectionStatus,
  IDLE_SYNC_STATUS,
} from "@/lib/sync/sync-status";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const { SyncWatcher } = await import("./SyncWatcher.component");

const SUCCEEDED: CollectionStatus = {
  ...IDLE_SYNC_STATUS,
  coversPending: 0,
  state: "succeeded",
  startedAt: "2026-10-18T10:00:00.000Z",
  finishedAt: "2026-10-18T10:02:00.000Z",
};
const CHECKING: CollectionStatus = {
  ...IDLE_SYNC_STATUS,
  coversPending: 0,
  state: "checking",
  startedAt: "2026-10-18T10:05:00.000Z",
};
const getToken = vi.fn(async (action: string) => `token-for-${action}`);

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  // The reader's own clock, nine hours ahead of the server's UTC.
  vi.stubEnv("TZ", "Asia/Tokyo");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  queryClient.clear();
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  getToken.mockClear();
});

function renderWatcher(
  initialStatus: CollectionStatus,
  {
    fetchedAt = "2026-10-18T10:02:00.000Z",
    needsSync = false,
  }: { fetchedAt?: string | null; needsSync?: boolean } = {}
) {
  act(() => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <TurnstileContext value={getToken}>
          <SyncWatcher
            username="alice"
            initialStatus={initialStatus}
            fetchedAt={fetchedAt}
            needsSync={needsSync}
            gameCount={0}
          />
        </TurnstileContext>
      </QueryClientProvider>
    );
  });
}

function statusText(): string {
  return container.querySelector('[role="status"]')?.textContent ?? "";
}

/** Fetch answers per URL; the view beacon gets a 204. */
function answer(responses: Record<string, () => Response>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    const respond = responses[url];
    if (respond !== undefined) {
      return respond();
    }
    return new Response(null, { status: 204 });
  });
}

function refreshButton(): HTMLButtonElement {
  const button = container.querySelector("button");
  if (button === null) {
    throw new Error("The refresh button is not rendered");
  }

  return button;
}

const SCRIPT_PRELOAD =
  '<link rel="preload" href="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit" as="script"/>';

function serverHtml({ needsSync }: { needsSync: boolean }): string {
  return renderToString(
    <QueryClientProvider client={queryClient}>
      <TurnstileContext value={getToken}>
        <SyncWatcher
          username="alice"
          initialStatus={SUCCEEDED}
          fetchedAt="2026-10-18T10:02:00.000Z"
          needsSync={needsSync}
          gameCount={0}
        />
      </TurnstileContext>
    </QueryClientProvider>
  );
}

describe("SyncWatcher on the server", () => {
  it("hints Cloudflare's script in the page's HTML when the visit will start a sync", () => {
    expect(serverHtml({ needsSync: true })).toContain(SCRIPT_PRELOAD);
  });

  it("hints nothing when the copy is fresh, as no token is asked for until a press", () => {
    expect(serverHtml({ needsSync: false })).not.toContain(
      "challenges.cloudflare.com"
    );
  });
});

describe("SyncWatcher", () => {
  it("keeps focus on the refresh button while the sync it started runs", async () => {
    const fetchSpy = answer({
      "/api/refresh/alice": () => Response.json(CHECKING, { status: 202 }),
      "/api/sync/alice": () => Response.json(CHECKING),
    });
    renderWatcher(SUCCEEDED);
    const button = refreshButton();
    button.focus();

    await act(async () => {
      button.click();
    });

    await vi.waitFor(async () => {
      await act(async () => {});
      expect(container.textContent).toContain("Checking.");
    });

    expect(refreshButton()).toBe(button);
    expect(container.querySelector('[role="status"]')?.contains(button)).toBe(
      false
    );
    expect(document.activeElement).toBe(button);
    expect(button.hasAttribute("disabled")).toBe(false);
    expect(button.getAttribute("aria-disabled")).toBe("true");
    expect(button.textContent).toBe("Refreshing from BGG");

    await act(async () => {
      button.click();
    });

    const refreshCalls = fetchSpy.mock.calls.filter(
      ([url]) => url === "/api/refresh/alice"
    );
    expect(refreshCalls).toHaveLength(1);
  });

  it("offers an enabled refresh once no sync runs", () => {
    renderWatcher(SUCCEEDED);

    expect(refreshButton().getAttribute("aria-disabled")).toBeNull();
    expect(refreshButton().textContent).toBe("Refresh from BGG");
  });

  it("starts the sync a stale copy needs, then announces the checking state", async () => {
    const fetchSpy = answer({
      "/api/sync/alice": () => Response.json(CHECKING, { status: 202 }),
    });

    renderWatcher(SUCCEEDED, { needsSync: true });

    await vi.waitFor(async () => {
      await act(async () => {});
      expect(statusText()).toContain("Checking. Updated");
    });
    expect(getToken).toHaveBeenCalledWith("sync");
    expect(
      fetchSpy.mock.calls.filter(([url]) => url === "/api/sync/alice")
    ).toHaveLength(1);
  });

  it("waits offline for the connection before it starts the sync a stale copy needs", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    answer({
      "/api/sync/alice": () => Response.json(CHECKING, { status: 202 }),
    });
    renderWatcher(SUCCEEDED, { needsSync: true });
    expect(getToken).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new Event("online"));
    });

    await vi.waitFor(async () => {
      await act(async () => {});
      expect(statusText()).toContain("Checking. Updated");
    });
    expect(getToken).toHaveBeenCalledTimes(1);
  });

  it("keeps the copy, queues nothing and offers to verify and try again when the bot check fails", async () => {
    getToken.mockRejectedValueOnce(new Error("the check failed"));
    const fetchSpy = answer({
      "/api/sync/alice": () => Response.json(CHECKING, { status: 202 }),
    });

    renderWatcher(SUCCEEDED, { needsSync: true });

    await vi.waitFor(async () => {
      await act(async () => {});
      expect(statusText()).toContain(
        "The bot check did not pass, so no sync started."
      );
    });
    expect(statusText()).toContain("Updated 18 Oct 2026, 19:02.");
    expect(
      fetchSpy.mock.calls.filter(([url]) => url === "/api/sync/alice")
    ).toHaveLength(0);
    const button = refreshButton();
    expect(button.textContent).toBe("Verify and try again");

    await act(async () => {
      button.click();
    });
    await vi.waitFor(async () => {
      await act(async () => {});
      expect(statusText()).toContain("Checking. Updated");
    });
    expect(getToken).toHaveBeenLastCalledWith("sync");
  });

  it("says busy, try again in a few minutes, when a cap refuses the name", async () => {
    answer({
      "/api/sync/alice": () =>
        Response.json(
          { refusal: "busy" },
          { status: 503, headers: { "Retry-After": "180" } }
        ),
    });

    renderWatcher(
      { ...IDLE_SYNC_STATUS, coversPending: 0 },
      { fetchedAt: null, needsSync: true }
    );

    await vi.waitFor(async () => {
      await act(async () => {});
      expect(statusText()).toContain("Busy, try again in a few minutes.");
    });
    expect(refreshButton().textContent).toBe("Try again");
  });

  it("offers to try again through the sync route after a failed first sync", async () => {
    const fetchSpy = answer({
      "/api/sync/alice": () => Response.json(CHECKING, { status: 202 }),
    });
    renderWatcher(
      { ...SUCCEEDED, state: "failed", reason: "fetch_failed" },
      { fetchedAt: null }
    );
    expect(statusText()).toContain(
      "This collection could not be fetched from BoardGameGeek."
    );
    const button = refreshButton();
    expect(button.textContent).toBe("Try again");

    await act(async () => {
      button.click();
    });

    await vi.waitFor(() => {
      expect(
        fetchSpy.mock.calls.filter(([url]) => url === "/api/sync/alice")
      ).toHaveLength(1);
    });
  });

  it("marks a collection with nothing stored and nothing on its way, so the view drops its placeholders, until it asks again", async () => {
    answer({
      "/api/sync/alice": () => Response.json(CHECKING, { status: 202 }),
    });
    const isMarked = () =>
      container.querySelector("[data-sync-stopped]") !== null;
    renderWatcher(
      { ...SUCCEEDED, state: "failed", reason: "fetch_failed" },
      { fetchedAt: null }
    );
    expect(isMarked()).toBe(true);

    await act(async () => {
      refreshButton().click();
    });

    await vi.waitFor(async () => {
      await act(async () => {});
      expect(statusText()).toContain("Checking");
    });
    expect(isMarked()).toBe(false);
  });

  it("sends its times in UTC with the region silent, then turns them to the reader's clock and announces from there", () => {
    const html = serverHtml({ needsSync: false });
    expect(html).toContain("Updated 18 Oct 2026, 10:02 UTC.");
    expect(html).toContain('aria-live="off"');

    renderWatcher(SUCCEEDED);

    expect(statusText()).toBe("Updated 18 Oct 2026, 19:02.");
    expect(
      container.querySelector('[role="status"]')?.getAttribute("aria-live")
    ).toBe("polite");
  });

  it("says when refresh is available again after a throttled press", async () => {
    answer({
      "/api/refresh/alice": () =>
        Response.json(SUCCEEDED, {
          status: 429,
          headers: { "Retry-After": "42" },
        }),
    });
    renderWatcher(SUCCEEDED);

    await act(async () => {
      refreshButton().click();
    });

    await vi.waitFor(async () => {
      await act(async () => {});
      expect(statusText()).toContain(
        "Refresh is available again in 42 seconds."
      );
    });
  });

  it("announces one line while syncing and counts the games outside the live region", () => {
    answer({
      "/api/sync/alice": () =>
        Response.json({
          ...CHECKING,
          state: "running",
          stored: 20,
          expected: 60,
        }),
    });
    renderWatcher({
      ...CHECKING,
      state: "running",
      stored: 20,
      expected: 60,
    });

    expect(statusText()).toBe("Syncing. Updated 18 Oct 2026, 19:02.");
    expect(container.textContent).toContain("20 of 60 games.");
  });

  it("says a visit's sync ran under a minute ago when the sync route throttles it", async () => {
    answer({
      "/api/sync/alice": () =>
        Response.json(SUCCEEDED, {
          status: 429,
          headers: { "Retry-After": "42" },
        }),
    });
    renderWatcher(SUCCEEDED, { needsSync: true });

    await vi.waitFor(async () => {
      await act(async () => {});
      expect(statusText()).toContain(
        "A sync for this collection ran under a minute ago. Try again in 42 seconds."
      );
    });
  });

  it("hides the button for a name BGG does not know", () => {
    renderWatcher(
      { ...IDLE_SYNC_STATUS, coversPending: 0, state: "not_found" },
      { fetchedAt: null }
    );

    expect(statusText()).toContain("No BGG user has that name.");
    expect(container.querySelector("button")).toBeNull();
  });
});
