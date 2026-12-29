// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapPage } from "yagram/page";
import { components } from "./components.ts";
import { map } from "virtual:yagram";

const FLOWS = (map.system?.flows ?? []).flatMap(({ flows }) => flows);

let root: Root;

function goTo(hash: string) {
  act(() => {
    history.replaceState(null, "", hash);
    dispatchEvent(new HashChangeEvent("hashchange"));
  });
}

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.spyOn(console, "error");
  // jsdom lays nothing out, so it has no scrolling to do and no size to watch.
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe = vi.fn();
      disconnect = vi.fn();
    }
  );
  history.replaceState(null, "", "#");
  const container = document.createElement("div");
  document.body.replaceChildren(container);
  root = createRoot(container);
  act(() => root.render(<MapPage map={map} components={components} />));
});

afterEach(() => {
  act(() => root.unmount());
  // React warns there, as of two entries that share a key.
  expect(console.error).not.toHaveBeenCalled();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Meeplewall's map", () => {
  it.each(
    FLOWS.flatMap((flow) => [
      { hash: `#flow/${flow.id}`, start: 0, count: flow.steps.length },
      ...flow.cases.map(({ id, after, steps }) => ({
        hash: `#flow/${flow.id}/${id}`,
        start: after,
        count: after + steps.length,
      })),
    ])
  )("plays every step of $hash", ({ hash, start, count }) => {
    goTo(hash);
    expect(document.querySelector("#step-count")?.textContent).toBe(
      `Step ${start + 1} of ${count}`
    );
    const steps = document.querySelectorAll("#steps button");
    expect(steps).toHaveLength(count);
    for (const step of steps) {
      act(() => {
        step.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      expect(
        document.querySelectorAll("#system-drawing [data-busy]").length
      ).toBeGreaterThan(0);
    }
  });

  it("shows its code marks as code, never as backticks", () => {
    expect(document.body.textContent).not.toContain("`");
  });
});
