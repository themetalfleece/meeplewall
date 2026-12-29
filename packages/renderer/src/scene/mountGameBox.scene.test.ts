// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameBoxInput, ViewKey } from "../types.js";
import { mountGameBox } from "./mountGameBox.js";

const scenes = vi.hoisted(() => {
  const steps: ViewKey[] = [];
  return { steps, disposed: 0 };
});

// Stands in for the scene, which needs WebGL, to record what the handle passes it.
vi.mock("./GameBoxScene.js", () => ({
  GameBoxScene: class {
    static createRenderer(): object {
      return {};
    }

    update(): void {}

    step(action: ViewKey): void {
      scenes.steps.push(action);
    }

    dispose(): void {
      scenes.disposed += 1;
    }
  },
}));

const game: GameBoxInput = {
  size: { width: 270, height: 310, depth: 90 },
  covers: { front: "/cover.webp" },
  sideColor: "#182828",
  edgeColor: "#0e1818",
};

afterEach(() => {
  scenes.steps.splice(0);
  scenes.disposed = 0;
});

describe("mountGameBox with WebGL", () => {
  it("passes a step to the scene, and none once it is unmounted", () => {
    const handle = mountGameBox({
      element: document.createElement("div"),
      game,
    });

    handle.step("zoom-in");
    handle.unmount();
    handle.step("zoom-out");

    expect(scenes.steps).toEqual(["zoom-in"]);
    expect(scenes.disposed).toBe(1);
  });
});
