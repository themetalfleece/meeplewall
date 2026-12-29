// @vitest-environment jsdom

import { act, Suspense, use, useCallback, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getByRole } from "@testing-library/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RetryStatus } from "./RetryStatus.component";
import { RETRYING_MIN_MS, RETRYING_TEXT } from "./RetryStatus.constants";
import { useRetryRun } from "./RetryStatus.hooks";

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.useRealTimers();
});

function Fetched({ request }: { request: Promise<void> }) {
  use(request);

  return <p>The segment, fetched again</p>;
}

/** The error page's stand-in: Try again starts the retry, and its unmount says it has gone. */
function FailedPage({ onRetry }: { onRetry: () => void }) {
  const { start, leave } = useRetryRun();
  const handleRetry = useCallback(() => {
    start(onRetry);
  }, [onRetry, start]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: only the unmount says it has gone.
  useEffect(() => leave, []);

  return (
    <button type="button" onClick={handleRetry}>
      Try again
    </button>
  );
}

/**
 * A failed page that a retry swaps for the page fetched again, whose `main` shows a skeleton
 * marked busy until `request` settles, as a page's Suspense fallback does.
 */
function Retried({ request }: { request: Promise<void> | null }) {
  const [isRetried, setIsRetried] = useState(false);
  const handleRetry = useCallback(() => {
    setIsRetried(true);
  }, []);
  if (!isRetried) {
    return <FailedPage onRetry={handleRetry} />;
  }

  return (
    <main id="main-content" tabIndex={-1}>
      <Suspense fallback={<div aria-busy="true">The skeleton</div>}>
        {request === null ? (
          <p>The segment, fetched again</p>
        ) : (
          <Fetched request={request} />
        )}
      </Suspense>
    </main>
  );
}

/** Flushes the microtasks a MutationObserver reports in, and the timers due by now. */
async function settle(ms = 0): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    vi.advanceTimersByTime(ms);
    await Promise.resolve();
  });
}

function observeSaid(region: Element): {
  said: string[];
  stop: () => void;
} {
  const said: string[] = [];
  const observer = new MutationObserver(() => {
    said.push(region.textContent ?? "");
  });
  observer.observe(region, {
    childList: true,
    characterData: true,
    subtree: true,
  });

  return { said, stop: () => observer.disconnect() };
}

describe("RetryStatus", () => {
  it("says it is trying again once, from a live region outside what it holds, through the skeleton the retry brings in, and clears it once the content shows", async () => {
    let resolve: () => void = () => undefined;
    const request = new Promise<void>((settleRequest) => {
      resolve = settleRequest;
    });
    act(() => {
      root.render(
        <RetryStatus>
          <Retried request={request} />
        </RetryStatus>
      );
    });
    const region = getByRole(container, "status");
    expect(region.textContent).toBe("");
    const { said, stop } = observeSaid(region);

    await act(async () => {
      getByRole(container, "button", { name: "Try again" }).click();
    });
    await settle(2 * RETRYING_MIN_MS);

    expect(container.textContent).toContain("The skeleton");
    expect(region.textContent).toBe(RETRYING_TEXT);

    await act(async () => {
      resolve();
    });
    await settle();
    stop();

    expect(container.textContent).toContain("The segment, fetched again");
    expect(getByRole(container, "status")).toBe(region);
    expect(region.textContent).toBe("");
    expect(said).toEqual([RETRYING_TEXT, ""]);
  });

  it("holds the line a second from the press, however soon the content shows", async () => {
    act(() => {
      root.render(
        <RetryStatus>
          <Retried request={null} />
        </RetryStatus>
      );
    });
    const region = getByRole(container, "status");

    await act(async () => {
      getByRole(container, "button", { name: "Try again" }).click();
    });
    await settle(RETRYING_MIN_MS - 1);

    expect(container.textContent).toContain("The segment, fetched again");
    expect(region.textContent).toBe(RETRYING_TEXT);

    await settle(1);

    expect(region.textContent).toBe("");
  });
});
