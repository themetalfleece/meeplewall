// @vitest-environment jsdom

import { act, useRef } from "react";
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
import { useStillPage } from "./still-page";

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

let container: HTMLDivElement;
let root: Root;

function Sheet() {
  const dialogRef = useRef<HTMLDialogElement>(null);
  useStillPage(dialogRef);

  return (
    <dialog ref={dialogRef} open>
      <h2>Title</h2>
      <input type="search" aria-label="Find a tag" />
      <div data-list="long" style={{ overflowY: "auto" }}>
        <p>Row</p>
      </div>
      <div data-list="short" style={{ overflowY: "auto" }}>
        <p>Row</p>
        <input type="range" aria-label="Weight" />
      </div>
    </dialog>
  );
}

function find(selector: string): HTMLElement {
  const element = container.querySelector(selector);
  if (!(element instanceof HTMLElement)) {
    throw new Error(`Nothing matches ${selector}`);
  }

  return element;
}

/** Drags `fingers` from `selector`, and says whether the browser may still scroll for it. */
function canScrollFrom({
  selector,
  fingers = 1,
  at = { x: 0, y: 0 },
}: {
  selector: string;
  fingers?: number;
  at?: { x: number; y: number };
}): boolean {
  const target = find(selector);
  const touches = Array.from({ length: fingers }, () => ({
    clientX: at.x,
    clientY: at.y,
  }));
  const start = new Event("touchstart", { bubbles: true });
  const move = new Event("touchmove", { bubbles: true, cancelable: true });
  Object.defineProperty(start, "touches", { value: touches });
  Object.defineProperty(move, "touches", { value: touches });
  target.dispatchEvent(start);

  return target.dispatchEvent(move);
}

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => root.render(<Sheet />));
  Object.defineProperty(find("[data-list=long]"), "scrollHeight", {
    value: 500,
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

describe("useStillPage", () => {
  it("holds the page under a finger on the dialog, its backdrop or a list too short to scroll", () => {
    expect(canScrollFrom({ selector: "h2" })).toBe(false);
    expect(canScrollFrom({ selector: "dialog" })).toBe(false);
    expect(canScrollFrom({ selector: "[type=search]" })).toBe(false);
    expect(canScrollFrom({ selector: "[data-list=short] p" })).toBe(false);
  });

  it("leaves a finger to a list that scrolls, a slider and a pinch", () => {
    expect(canScrollFrom({ selector: "[data-list=long] p" })).toBe(true);
    expect(canScrollFrom({ selector: "[type=range]" })).toBe(true);
    expect(canScrollFrom({ selector: "h2", fingers: 2 })).toBe(true);
  });

  it.each([
    { seen: "a page zoomed in", scale: 2, height: 300, canMove: true },
    { seen: "a keyboard over it", scale: 1, height: 420, canMove: true },
    { seen: "the whole window", scale: 1, height: 800, canMove: false },
    { seen: "an address bar", scale: 1, height: 740, canMove: false },
  ])(
    "lets a finger move the window where the visitor sees $seen: $canMove",
    ({ scale, height, canMove }) => {
      vi.stubGlobal("innerHeight", 800);
      vi.stubGlobal("visualViewport", { scale, height });

      expect(canScrollFrom({ selector: "h2" })).toBe(canMove);
    }
  );

  it("holds a finger on the backdrop of a dialog that scrolls itself", () => {
    const dialog = find("dialog");
    dialog.style.overflowY = "auto";
    Object.defineProperty(dialog, "scrollHeight", { value: 500 });
    dialog.getBoundingClientRect = () => new DOMRect(20, 20, 300, 300);

    expect(canScrollFrom({ selector: "dialog", at: { x: 5, y: 5 } })).toBe(
      false
    );
    expect(canScrollFrom({ selector: "dialog", at: { x: 50, y: 50 } })).toBe(
      true
    );
  });

  it("leaves a finger to a dialog taller than a short window, which scrolls itself", () => {
    const dialog = find("dialog");
    dialog.style.overflowY = "auto";
    Object.defineProperty(dialog, "scrollHeight", { value: 500 });

    expect(canScrollFrom({ selector: "h2" })).toBe(true);
  });
});
