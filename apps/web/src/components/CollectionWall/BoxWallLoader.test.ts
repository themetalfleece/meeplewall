import { describe, expect, it, vi } from "vitest";
import { BoxWallLoader } from "./BoxWallLoader";
import type { MountBoxWall } from "./CollectionWall.types";

const mountBoxWall: MountBoxWall = () => ({
  setBox: () => undefined,
  removeBox: () => undefined,
  setLifted: () => undefined,
  setHidden: () => undefined,
  pictureOf: () => null,
  redraw: () => undefined,
  unmount: () => undefined,
});

async function settle() {
  await Promise.resolve();
  await Promise.resolve();
}

describe("BoxWallLoader", () => {
  it("imports nothing until asked, then once, telling its listeners", async () => {
    const importMountBoxWall = vi.fn(() => Promise.resolve(mountBoxWall));
    const loader = new BoxWallLoader({ importMountBoxWall });
    const listener = vi.fn();
    loader.subscribe(listener);
    expect(loader.getSnapshot()).toEqual({ kind: "idle" });
    expect(importMountBoxWall).not.toHaveBeenCalled();

    loader.load();
    loader.load();
    expect(loader.getSnapshot()).toEqual({ kind: "loading" });
    await settle();
    loader.load();

    expect(importMountBoxWall).toHaveBeenCalledOnce();
    expect(loader.getSnapshot()).toEqual({ kind: "loaded", mountBoxWall });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("records a failed import instead of throwing, and imports afresh when asked again", async () => {
    const importMountBoxWall = vi
      .fn<() => Promise<MountBoxWall>>()
      .mockRejectedValueOnce(new Error("Failed to load chunk"))
      .mockResolvedValue(mountBoxWall);
    const loader = new BoxWallLoader({ importMountBoxWall });

    loader.load();
    await settle();
    expect(loader.getSnapshot()).toEqual({ kind: "failed" });

    loader.load();
    await settle();
    expect(importMountBoxWall).toHaveBeenCalledTimes(2);
    expect(loader.getSnapshot()).toEqual({ kind: "loaded", mountBoxWall });
  });

  it("starts loaded with a mount function at hand, and imports nothing", () => {
    const importMountBoxWall = vi.fn(() => Promise.resolve(mountBoxWall));
    const loader = new BoxWallLoader({
      importMountBoxWall,
      loaded: mountBoxWall,
    });

    loader.load();

    expect(importMountBoxWall).not.toHaveBeenCalled();
    expect(loader.getSnapshot()).toEqual({ kind: "loaded", mountBoxWall });
  });
});
