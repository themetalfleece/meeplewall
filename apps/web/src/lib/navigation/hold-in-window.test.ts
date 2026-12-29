// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdInWindow, letGoInWindow } from "./hold-in-window";

const scrollTo = vi.fn();
let frames: FrameRequestCallback[] = [];

function runFrame() {
  const due = frames;
  frames = [];
  for (const frame of due) {
    frame(0);
  }
}

/** An element on the page whose top always reads `top`, so a hold elsewhere scrolls every frame. */
function elementAt(top: number): HTMLElement {
  const element = document.createElement("div");
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(
    new DOMRect(0, top, 100, 100)
  );
  document.body.append(element);
  return element;
}

describe("holding an element in the window", () => {
  beforeEach(() => {
    frames = [];
    scrollTo.mockReset();
    vi.stubGlobal("scrollTo", scrollTo);
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) =>
      frames.push(frame)
    );
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it("stops scrolling the page once it is let go", () => {
    holdInWindow({ element: elementAt(40), top: 0 });
    runFrame();
    expect(scrollTo).toHaveBeenCalledTimes(2);

    letGoInWindow();
    runFrame();

    expect(scrollTo).toHaveBeenCalledTimes(2);
    expect(frames).toEqual([]);
  });

  it.each(["keydown", "pointerdown", "touchstart", "wheel"])(
    "lets go at the visitor's %s, so the page stays where they take it",
    (type) => {
      holdInWindow({ element: elementAt(40), top: 0 });
      scrollTo.mockReset();

      document.body.dispatchEvent(new Event(type, { bubbles: true }));
      runFrame();

      expect(scrollTo).not.toHaveBeenCalled();
      expect(frames).toEqual([]);
    }
  );

  it("gives way to a later hold", () => {
    holdInWindow({ element: elementAt(40), top: 0 });
    holdInWindow({ element: elementAt(70), top: 0 });
    scrollTo.mockReset();
    runFrame();

    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      top: 70,
      behavior: "instant",
    });
  });
});
