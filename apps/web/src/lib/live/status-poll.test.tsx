// @vitest-environment jsdom

import { act } from "react";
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
import { z } from "zod";
import { stubEventSource } from "@/lib/testing/fake-event-source";
import {
  fetchPolledStatus,
  STATUS_POLL_INTERVAL_MS,
  type StatusPoll,
  useStatusPoll,
} from "./status-poll";

const statusSchema = z.object({ state: z.enum(["waiting", "done"]) });
type Status = z.infer<typeof statusSchema>;

const WAITING: Status = { state: "waiting" };
const DONE: Status = { state: "done" };

function json(body: unknown, init: ResponseInit = {}): Response {
  return new Response(JSON.stringify(body), init);
}

let container: HTMLDivElement;
let root: Root;
let queryClient: QueryClient;
const seen: StatusPoll<Status>[] = [];

function isWaiting(status: Status): boolean {
  return status.state === "waiting";
}

function PollProbe({ initialStatus }: { initialStatus: Status }) {
  seen.push(
    useStatusPoll({
      queryKey: ["probe"],
      url: "/api/probe",
      eventsUrl: "/api/probe/events",
      schema: statusSchema,
      initialStatus,
      isWaiting,
    })
  );
  return null;
}

function render(initialStatus: Status) {
  act(() => {
    root.render(
      <QueryClientProvider client={queryClient}>
        <PollProbe initialStatus={initialStatus} />
      </QueryClientProvider>
    );
  });
}

function setVisibility(visibility: DocumentVisibilityState) {
  Object.defineProperty(document, "visibilityState", {
    configurable: true,
    value: visibility,
  });
  act(() => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  seen.length = 0;
  container = document.createElement("div");
  root = createRoot(container);
  queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
});

afterEach(() => {
  act(() => root.unmount());
  queryClient.clear();
  setVisibility("visible");
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("fetchPolledStatus", () => {
  it("reads the route with the caller's signal, never from a cache, and parses the body", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json(WAITING));
    const signal = new AbortController().signal;

    expect(
      await fetchPolledStatus({
        url: "/api/probe",
        schema: statusSchema,
        signal,
      })
    ).toEqual({ kind: "status", status: WAITING });
    expect(fetchSpy).toHaveBeenCalledWith("/api/probe", {
      signal: expect.any(AbortSignal),
      cache: "no-store",
    });
  });

  it("reads a 503 busy refusal as busy, not as a failure", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ refusal: "busy" }, { status: 503 })
    );

    expect(
      await fetchPolledStatus({
        url: "/api/probe",
        schema: statusSchema,
        signal: new AbortController().signal,
      })
    ).toEqual({ kind: "busy" });
  });

  it("rejects any other non-2xx answer, a 503 without the busy body included", async () => {
    for (const response of [
      json({}, { status: 500 }),
      new Response("Service Unavailable", { status: 503 }),
    ]) {
      vi.spyOn(globalThis, "fetch").mockResolvedValue(response);

      await expect(
        fetchPolledStatus({
          url: "/api/probe",
          schema: statusSchema,
          signal: new AbortController().signal,
        })
      ).rejects.toThrow(`answered ${response.status}`);
    }
  });

  it("rejects a body that is not a status", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json({ state: "paused" }));

    await expect(
      fetchPolledStatus({
        url: "/api/probe",
        schema: statusSchema,
        signal: new AbortController().signal,
      })
    ).rejects.toThrow();
  });
});

describe("useStatusPoll", () => {
  it("asks every 2 seconds while the status waits, and stops once it does not", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json(WAITING))
      .mockResolvedValue(json(DONE));

    render(WAITING);
    expect(fetchSpy).not.toHaveBeenCalled();

    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS - 50));
    expect(fetchSpy).not.toHaveBeenCalled();
    await act(() => vi.advanceTimersByTimeAsync(100));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS));
    expect(seen.at(-1)?.status).toEqual(DONE);

    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS * 3));
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("asks nothing for a status that does not wait", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(DONE);
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS * 3));

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("keeps the last status through a busy answer and goes on polling", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(json({ refusal: "busy" }, { status: 503 }))
      .mockResolvedValue(json(DONE));

    render(WAITING);
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS + 50));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)?.status).toEqual(WAITING);

    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS));
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(seen.at(-1)?.status).toEqual(DONE);
  });

  it("asks nothing while the tab is hidden, and goes on once it shows again", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json(WAITING));

    render(WAITING);
    setVisibility("hidden");
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS * 3));
    expect(fetchSpy).not.toHaveBeenCalled();

    setVisibility("visible");
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS + 50));
    expect(fetchSpy).toHaveBeenCalled();
  });

  it("starts polling when a start request sets a waiting status under its key", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(json(DONE));

    render(DONE);
    act(() => {
      queryClient.setQueryData(["probe"], WAITING);
    });
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(seen.at(-1)?.status).toEqual(WAITING);
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS + 50));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)?.status).toEqual(DONE);
  });

  it("moves its update time on each answer, even one that repeats the status", async () => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(WAITING));

    render(WAITING);
    const first = seen.at(-1)?.updatedAt;
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS + 50));

    expect(seen.at(-1)?.status).toEqual(WAITING);
    expect(seen.at(-1)?.updatedAt).toBeGreaterThan(first ?? Infinity);
  });
});

describe("useStatusPoll with a stream", () => {
  it("follows the stream while the status waits, asking nothing once it delivers, and closes it after", async () => {
    vi.useFakeTimers();
    const { opened } = stubEventSource();
    const fetchSpy = vi.spyOn(globalThis, "fetch");

    render(WAITING);
    expect(opened.map((source) => source.url)).toEqual(["/api/probe/events"]);
    await opened[0]?.send({ event: "status", status: WAITING });
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS * 5));
    expect(fetchSpy).not.toHaveBeenCalled();

    await opened[0]?.send({ event: "status", status: DONE });
    expect(seen.at(-1)?.status).toEqual(DONE);
    expect(opened[0]?.isClosed).toBe(true);
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS * 5));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(opened).toHaveLength(1);
  });

  it("opens no stream for a status that does not wait", () => {
    const { opened } = stubEventSource();

    render(DONE);

    expect(opened).toEqual([]);
  });

  it("asks while the stream is broken, and stops once another one delivers", async () => {
    vi.useFakeTimers();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const { opened } = stubEventSource();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(WAITING));
    render(WAITING);
    await opened[0]?.send({ event: "status", status: WAITING });

    await opened[0]?.send({ event: "error" });
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS + 50));
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    expect(opened).toHaveLength(2);
    await opened[1]?.send({ event: "status", status: WAITING });
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS * 3));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("asks again after the server ended the stream with the page still waiting", async () => {
    vi.useFakeTimers();
    const { opened } = stubEventSource();
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async () => json(DONE));
    render(WAITING);

    await opened[0]?.send({ event: "status", status: WAITING });
    await opened[0]?.send({ event: "done" });
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS + 50));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(seen.at(-1)?.status).toEqual(DONE);
    expect(opened).toHaveLength(1);
  });

  it("keeps the streamed status when a poll sent before it answers after it", async () => {
    vi.useFakeTimers();
    const { opened } = stubEventSource();
    let answer: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(
      () =>
        new Promise((resolve) => {
          answer = resolve;
        })
    );
    render(WAITING);
    await act(() => vi.advanceTimersByTimeAsync(STATUS_POLL_INTERVAL_MS + 50));

    await opened[0]?.send({ event: "status", status: DONE });
    await act(async () => answer(json(WAITING)));

    expect(seen.at(-1)?.status).toEqual(DONE);
  });
});
