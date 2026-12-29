// @vitest-environment jsdom

import { Activity, act, type ReactNode, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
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
import { COVERS_WAIT_MS } from "@/lib/live/covers-wait";
import {
  type CollectionStatus,
  IDLE_SYNC_STATUS,
} from "@/lib/sync/sync-status";
import { stubEventSource } from "@/lib/testing/fake-event-source";
import { syncStatusQueryKey } from "./SyncWatcher.data";

const { refresh, router } = vi.hoisted(() => {
  const refreshRoute = vi.fn();
  // The same router on every render, as Next's is.
  return { refresh: refreshRoute, router: { refresh: refreshRoute } };
});

vi.mock("next/navigation", () => ({ useRouter: () => router }));

const {
  useRefreshOnSyncProgress,
  useStartSync,
  useSyncButton,
  useCollectionStatus,
  useViewBeacon,
} = await import("./SyncWatcher.hooks");
const { STATUS_POLL_INTERVAL_MS: POLL_INTERVAL_MS } = await import(
  "@/lib/live/status-poll"
);

const CHECKING: CollectionStatus = {
  ...IDLE_SYNC_STATUS,
  coversPending: 0,
  state: "checking",
  startedAt: "2026-10-18T10:00:00.000Z",
};
const RUNNING: CollectionStatus = {
  ...CHECKING,
  state: "running",
  stored: 0,
  expected: 60,
};
const SUCCEEDED: CollectionStatus = {
  ...CHECKING,
  state: "succeeded",
  finishedAt: "2026-10-18T10:02:00.000Z",
};

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;
const getToken = vi.fn(async (action: string) => `token-for-${action}`);

function render(element: ReactNode) {
  act(() => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <TurnstileContext value={getToken}>{element}</TurnstileContext>
      </QueryClientProvider>
    );
  });
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  container = document.createElement("div");
  root = createRoot(container);
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});

afterEach(() => {
  act(() => root.unmount());
  queryClient.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

function ProgressProbe({
  status,
  gameCount = 0,
}: {
  status: CollectionStatus;
  gameCount?: number;
}) {
  useRefreshOnSyncProgress({ status, gameCount });
  return null;
}

describe("useRefreshOnSyncProgress", () => {
  it("refreshes the route as the running sync stores more games, at most every 3 seconds, the last change included", () => {
    vi.useFakeTimers();
    render(<ProgressProbe status={RUNNING} />);
    render(<ProgressProbe status={{ ...RUNNING, stored: 20 }} />);
    expect(refresh).toHaveBeenCalledTimes(1);

    render(<ProgressProbe status={{ ...RUNNING, stored: 20 }} />);
    render(<ProgressProbe status={{ ...RUNNING, stored: 40 }} />);
    render(<ProgressProbe status={{ ...RUNNING, stored: 60 }} />);
    vi.advanceTimersByTime(2_999);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("refreshes the route as covers arrive, less often for a large collection", () => {
    vi.useFakeTimers();
    const waiting = { ...SUCCEEDED, coversPending: 3 };
    render(<ProgressProbe status={waiting} gameCount={1_000} />);
    render(
      <ProgressProbe
        status={{ ...waiting, coversPending: 2 }}
        gameCount={1_000}
      />
    );
    render(
      <ProgressProbe
        status={{ ...waiting, coversPending: 0 }}
        gameCount={1_000}
      />
    );
    expect(refresh).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(9_999);
    expect(refresh).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("makes up for a refresh planned when the page was left, and refreshes on later changes", () => {
    vi.useFakeTimers();
    const waiting = { ...SUCCEEDED, coversPending: 3 };
    function renderPage({
      coversPending,
      isShown,
    }: {
      coversPending: number;
      isShown: boolean;
    }) {
      render(
        <Activity mode={isShown ? "visible" : "hidden"}>
          <ProgressProbe status={{ ...waiting, coversPending }} />
        </Activity>
      );
    }
    renderPage({ coversPending: 3, isShown: true });
    renderPage({ coversPending: 2, isShown: true });
    renderPage({ coversPending: 1, isShown: true });
    expect(refresh).toHaveBeenCalledTimes(1);

    renderPage({ coversPending: 1, isShown: false });
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    renderPage({ coversPending: 1, isShown: true });
    expect(refresh).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(60_000);
    renderPage({ coversPending: 0, isShown: true });
    expect(refresh).toHaveBeenCalledTimes(3);
  });

  it("refreshes at once when the sync ends, in place of a refresh still planned", () => {
    vi.useFakeTimers();
    render(<ProgressProbe status={RUNNING} />);
    render(<ProgressProbe status={{ ...RUNNING, stored: 20 }} />);
    render(<ProgressProbe status={{ ...RUNNING, stored: 40 }} />);
    render(<ProgressProbe status={SUCCEEDED} />);
    expect(refresh).toHaveBeenCalledTimes(2);

    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("refreshes the route once when a waiting or running sync ends, failed too", () => {
    render(<ProgressProbe status={CHECKING} />);
    render(<ProgressProbe status={SUCCEEDED} />);
    render(<ProgressProbe status={RUNNING} />);
    render(<ProgressProbe status={{ ...SUCCEEDED, state: "failed" }} />);

    expect(refresh).toHaveBeenCalledTimes(2);
  });

  it("does not refresh a page that rendered an already finished sync", () => {
    render(<ProgressProbe status={SUCCEEDED} />);

    expect(refresh).not.toHaveBeenCalled();
  });
});

const seen: CollectionStatus[] = [];

function StatusProbe({ initialStatus }: { initialStatus: CollectionStatus }) {
  seen.push(
    useCollectionStatus({ username: "alice", initialStatus, gameCount: 0 })
  );
  return null;
}

describe("useCollectionStatus", () => {
  beforeEach(() => {
    seen.length = 0;
  });

  it("polls a waiting sync until it finishes, then refreshes the route", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify(SUCCEEDED)));

    render(<StatusProbe initialStatus={CHECKING} />);
    expect(seen.at(-1)).toEqual(CHECKING);

    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS + 50));

    expect(seen.at(-1)).toEqual(SUCCEEDED);
    expect(fetchSpy.mock.calls[0]?.[0]).toBe("/api/sync/alice");
    expect(fetchSpy.mock.calls[0]?.[1]?.signal).toBeInstanceOf(AbortSignal);
    expect(refresh).toHaveBeenCalledTimes(1);

    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("keeps polling a waiting sync through a busy answer, keeping its status", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ refusal: "busy" }), { status: 503 })
      )
      .mockResolvedValue(new Response(JSON.stringify(SUCCEEDED)));

    render(<StatusProbe initialStatus={CHECKING} />);
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS + 50));

    expect(seen.at(-1)).toEqual(CHECKING);
    expect(refresh).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS));

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(seen.at(-1)).toEqual(SUCCEEDED);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("follows the collection's stream until its covers are in too", async () => {
    vi.useFakeTimers();
    const { opened } = stubEventSource();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<StatusProbe initialStatus={CHECKING} />);
    expect(opened.map((source) => source.url)).toEqual([
      "/api/sync/alice/events",
    ]);
    await opened[0]?.send({
      event: "status",
      status: { ...SUCCEEDED, coversPending: 1 },
    });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(opened[0]?.isClosed).toBe(false);

    await opened[0]?.send({ event: "status", status: SUCCEEDED });
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(refresh).toHaveBeenCalledTimes(2);
    expect(opened[0]?.isClosed).toBe(true);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("gives up on covers once none arrived for 10 minutes, and waits again when the tab shows", async () => {
    vi.useFakeTimers();
    stubEventSource();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () =>
        Response.json({ ...SUCCEEDED, coversPending: 2 })
      );
    render(<StatusProbe initialStatus={{ ...SUCCEEDED, coversPending: 2 }} />);

    await act(() => vi.advanceTimersByTimeAsync(COVERS_WAIT_MS));
    const asked = fetchSpy.mock.calls.length;
    expect(asked).toBeGreaterThan(0);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(fetchSpy).toHaveBeenCalledTimes(asked);

    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS + 50));
    expect(fetchSpy.mock.calls.length).toBeGreaterThan(asked);
  });

  it("waits again for a count of covers it gave up on, once the count has changed", async () => {
    vi.useFakeTimers();
    let coversPending = 2;
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () =>
        Response.json({ ...SUCCEEDED, coversPending })
      );
    render(<StatusProbe initialStatus={{ ...SUCCEEDED, coversPending }} />);
    await act(() => vi.advanceTimersByTimeAsync(COVERS_WAIT_MS));

    for (const count of [5, 2]) {
      coversPending = count;
      await act(async () => {
        queryClient.setQueryData(syncStatusQueryKey("alice"), {
          ...SUCCEEDED,
          coversPending: count,
        });
        await vi.advanceTimersByTimeAsync(1);
      });
    }
    fetchSpy.mockClear();
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS + 50));

    expect(fetchSpy).toHaveBeenCalled();
  });

  it("does not poll a finished sync", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<StatusProbe initialStatus={SUCCEEDED} />);
    await act(() => vi.advanceTimersByTimeAsync(POLL_INTERVAL_MS * 3));

    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

let mutation: ReturnType<typeof useStartSync> | undefined;

function MutationProbe({
  fetchedAt = "2026-10-18T10:02:00.000Z",
}: {
  fetchedAt?: string | null;
}) {
  mutation = useStartSync({ username: "alice", fetchedAt });
  return null;
}

describe("useStartSync", () => {
  it("sends a fresh token for the action and stores the status it returns, so polling starts", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify(CHECKING), { status: 202 })
      );
    render(<MutationProbe />);

    await act(() => mutation?.mutateAsync("refresh"));

    expect(getToken).toHaveBeenCalledWith("refresh");
    expect(fetchSpy.mock.calls[0]?.[1]?.body).toBe(
      JSON.stringify({ token: "token-for-refresh" })
    );
    expect(queryClient.getQueryData(["sync-status", "alice"])).toEqual(
      CHECKING
    );
  });

  it("keeps the count of missing covers, which the answer says nothing of", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ ...IDLE_SYNC_STATUS, state: "checking" }, { status: 202 })
    );
    queryClient.setQueryData(["sync-status", "alice"], {
      ...SUCCEEDED,
      coversPending: 4,
    });
    render(<MutationProbe />);

    await act(() => mutation?.mutateAsync("refresh"));

    expect(queryClient.getQueryData(["sync-status", "alice"])).toMatchObject({
      state: "checking",
      coversPending: 4,
    });
  });

  it("refreshes the route when the answer is a sync that finished after the page rendered", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(Response.json(SUCCEEDED))
    );
    render(<MutationProbe fetchedAt="2026-10-17T10:00:00.000Z" />);

    await act(() => mutation?.mutateAsync("sync"));

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does not refresh when the finished sync is the page's own copy", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() =>
      Promise.resolve(Response.json(SUCCEEDED))
    );
    render(<MutationProbe />);

    await act(() => mutation?.mutateAsync("sync"));

    expect(refresh).not.toHaveBeenCalled();
  });

  it("keeps the answered status when a poll read before it lands after it", async () => {
    let answerGet: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_input, init) => {
      if (init?.method === "POST") {
        return Response.json(RUNNING, { status: 202 });
      }
      return new Promise((resolve) => {
        answerGet = resolve;
      });
    });
    render(
      <>
        <StatusProbe initialStatus={CHECKING} />
        <MutationProbe />
      </>
    );
    act(() => {
      queryClient.refetchQueries({ queryKey: ["sync-status", "alice"] });
    });

    await act(() => mutation?.mutateAsync("refresh"));
    await act(async () => {
      answerGet(Response.json(CHECKING));
    });

    expect(queryClient.getQueryData(["sync-status", "alice"])).toEqual(RUNNING);
  });

  it("keeps the polled status when the request was refused", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ refusal: "busy" }, { status: 503 })
    );
    queryClient.setQueryData(["sync-status", "alice"], SUCCEEDED);
    render(<MutationProbe />);

    await act(() => mutation?.mutateAsync("sync"));

    await vi.waitFor(() => {
      expect(mutation?.data).toEqual({ kind: "refused", refusal: "busy" });
    });
    expect(queryClient.getQueryData(["sync-status", "alice"])).toEqual(
      SUCCEEDED
    );
  });
});

function VisitProbe({ needsSync }: { needsSync: boolean }) {
  useSyncButton({
    username: "alice",
    status: SUCCEEDED,
    fetchedAt: "2026-10-17T10:00:00.000Z",
    needsSync,
  });
  return null;
}

describe("useSyncButton on a visit", () => {
  it("asks the sync route once, with a sync token, when the copy needs a sync", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify(CHECKING), { status: 202 })
      );

    // Strict mode runs each effect twice on mount, as development does.
    render(
      <StrictMode>
        <VisitProbe needsSync />
      </StrictMode>
    );
    render(
      <StrictMode>
        <VisitProbe needsSync />
      </StrictMode>
    );
    await vi.waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    });

    expect(getToken).toHaveBeenCalledWith("sync");
    expect(fetchSpy.mock.calls[0]?.[0]).toBe("/api/sync/alice");
  });

  it("asks nothing when the copy is fresh", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(<VisitProbe needsSync={false} />);
    await act(async () => {});

    expect(getToken).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});

function BeaconProbe() {
  useViewBeacon("first last");
  return null;
}

describe("useViewBeacon", () => {
  it("sends the view beacon once per page view", () => {
    const sendBeacon = vi.fn(() => true);
    vi.stubGlobal("navigator", { sendBeacon });

    render(<BeaconProbe />);
    render(<BeaconProbe />);

    expect(sendBeacon).toHaveBeenCalledTimes(1);
    expect(sendBeacon).toHaveBeenCalledWith("/api/view/first%20last");
  });

  it("falls back to a keepalive fetch where sendBeacon is missing or refuses", () => {
    vi.stubGlobal("navigator", {});
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(null, { status: 204 }));

    render(<BeaconProbe />);

    expect(fetchSpy).toHaveBeenCalledWith("/api/view/first%20last", {
      method: "POST",
      keepalive: true,
    });
  });
});
