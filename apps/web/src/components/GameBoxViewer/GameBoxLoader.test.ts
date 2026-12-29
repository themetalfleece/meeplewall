import { describe, expect, it, vi } from "vitest";
import { GameBoxLoader } from "./GameBoxLoader";
import type { GameBoxComponent } from "./GameBoxViewer.types";

function FakeGameBox() {
  return null;
}
const component: GameBoxComponent = FakeGameBox;

/** Waits out the import, then the task the loaded component is handed on in. */
async function settle() {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe("GameBoxLoader", () => {
  it("imports nothing until asked, then once, telling its listeners", async () => {
    const importGameBox = vi.fn(() => Promise.resolve(component));
    const loader = new GameBoxLoader({ importGameBox });
    const listener = vi.fn();
    loader.subscribe(listener);
    expect(loader.getSnapshot()).toEqual({ kind: "idle" });
    expect(importGameBox).not.toHaveBeenCalled();

    loader.load();
    loader.load();
    expect(loader.getSnapshot()).toEqual({ kind: "loading" });
    await settle();
    loader.load();

    expect(importGameBox).toHaveBeenCalledOnce();
    expect(loader.getSnapshot()).toEqual({
      kind: "loaded",
      GameBox: component,
    });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("records a failed import instead of throwing, and imports afresh when asked again", async () => {
    const importGameBox = vi
      .fn<() => Promise<GameBoxComponent>>()
      .mockRejectedValueOnce(new Error("Failed to load chunk"))
      .mockResolvedValue(component);
    const loader = new GameBoxLoader({ importGameBox });

    loader.load();
    await settle();
    expect(loader.getSnapshot()).toEqual({ kind: "failed" });

    loader.load();
    await settle();
    expect(importGameBox).toHaveBeenCalledTimes(2);
    expect(loader.getSnapshot()).toEqual({
      kind: "loaded",
      GameBox: component,
    });
  });

  it("hands the component on in a task after the one its code ran in", async () => {
    const loader = new GameBoxLoader({
      importGameBox: () => Promise.resolve(component),
    });

    loader.load();
    await Promise.resolve();
    await Promise.resolve();
    expect(loader.getSnapshot()).toEqual({ kind: "loading" });

    await settle();
    expect(loader.getSnapshot().kind).toBe("loaded");
  });

  it("starts loaded with a component at hand, and imports nothing", () => {
    const importGameBox = vi.fn(() => Promise.resolve(component));
    const loader = new GameBoxLoader({ importGameBox, loaded: component });

    loader.load();

    expect(loader.getSnapshot()).toEqual({
      kind: "loaded",
      GameBox: component,
    });
    expect(importGameBox).not.toHaveBeenCalled();
  });

  it("stops telling a listener once it unsubscribes", async () => {
    const loader = new GameBoxLoader({
      importGameBox: () => Promise.resolve(component),
    });
    const listener = vi.fn();
    const unsubscribe = loader.subscribe(listener);
    unsubscribe();

    loader.load();
    await settle();

    expect(listener).not.toHaveBeenCalled();
  });
});
