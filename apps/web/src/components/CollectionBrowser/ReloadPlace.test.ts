// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keepReloadPlace, returnToReloadPlace } from "./ReloadPlace";

const ENTRY_HEIGHT = 100;

/** A view of games 1 to 4, each with an expansion listed inside it, its first game at `top`. */
function viewAt(top: number): HTMLElement {
  const view = document.createElement("section");
  for (const [index, id] of ["1", "2", "3", "4"].entries()) {
    const entry = document.createElement("li");
    entry.dataset.entryId = id;
    const expansion = document.createElement("span");
    expansion.dataset.entryId = `9${id}`;
    entry.append(expansion);
    vi.spyOn(entry, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, top + index * ENTRY_HEIGHT, 300, ENTRY_HEIGHT)
    );
    view.append(entry);
  }
  document.body.append(view);

  return view;
}

describe("the place a reload returns to", () => {
  const scrollTo = vi.fn();
  let frames: FrameRequestCallback[] = [];

  function runFrame() {
    const due = frames;
    frames = [];
    for (const callback of due) {
      callback(0);
    }
  }

  beforeEach(() => {
    vi.stubGlobal("scrollTo", scrollTo);
    frames = [];
    vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) =>
      frames.push(callback)
    );
    window.history.replaceState({ router: "kept" }, "");
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    scrollTo.mockReset();
  });

  it("puts the game at the window's top back where it was, once, and leaves the router's state", () => {
    keepReloadPlace(viewAt(-230));
    returnToReloadPlace(viewAt(500));

    // Game 3 stood 30 px above the window's top; it now lies at 700.
    expect(scrollTo).toHaveBeenCalledExactlyOnceWith({
      top: window.scrollY + 730,
      behavior: "instant",
    });
    expect(window.history.state).toEqual({ router: "kept" });
    returnToReloadPlace(viewAt(500));
    expect(scrollTo).toHaveBeenCalledOnce();
  });

  it("follows the game as the entries above it come to their real heights, then lets go", () => {
    keepReloadPlace(viewAt(-230));
    const view = viewAt(500);
    returnToReloadPlace(view);
    const game = view.children.item(2);
    if (game === null) {
      throw new Error("The view lists no third game");
    }
    vi.spyOn(game, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, -58, 300, ENTRY_HEIGHT)
    );
    runFrame();

    expect(scrollTo).toHaveBeenLastCalledWith({
      top: window.scrollY - 28,
      behavior: "instant",
    });
    for (let frame = 0; frame < 10; frame += 1) {
      runFrame();
    }
    expect(frames).toEqual([]);
  });

  it("keeps the first game under the window's top where that falls between two rows", () => {
    const view = viewAt(-230);
    const game = view.children.item(2);
    if (game === null) {
      throw new Error("The view lists no third game");
    }
    // The row above has gone by, and this one starts 6 px down.
    vi.spyOn(game, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 6, 300, ENTRY_HEIGHT)
    );
    keepReloadPlace(view);

    expect(window.history.state).toMatchObject({
      meeplewallPlace: { entryId: "3", top: 6 },
    });
  });

  it("lets go of a game the page has dropped", () => {
    keepReloadPlace(viewAt(-230));
    const view = viewAt(500);
    returnToReloadPlace(view);
    scrollTo.mockReset();
    view.remove();
    runFrame();

    expect(scrollTo).not.toHaveBeenCalled();
    expect(frames).toEqual([]);
  });

  it("keeps nothing while the list's start is in the window, and drops the last place", () => {
    keepReloadPlace(viewAt(-230));
    keepReloadPlace(viewAt(40));

    expect(window.history.state).toEqual({ router: "kept" });
  });

  it("leaves the page as it is where the list no longer shows the game", () => {
    keepReloadPlace(viewAt(-230));
    returnToReloadPlace(document.createElement("section"));

    expect(scrollTo).not.toHaveBeenCalled();
  });

  it("ignores a state it did not write", () => {
    window.history.replaceState({ meeplewallPlace: { entryId: 3 } }, "");
    returnToReloadPlace(viewAt(500));

    expect(scrollTo).not.toHaveBeenCalled();
  });
});
