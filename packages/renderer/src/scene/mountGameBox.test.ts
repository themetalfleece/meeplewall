// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameBoxInput } from "../types.js";
import { mountGameBox } from "./mountGameBox.js";

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  return {
    ...actual,
    WebGLRenderer: vi.fn(function WebGLRenderer() {
      throw new Error("Error creating WebGL context.");
    }),
  };
});

const game: GameBoxInput = {
  size: { width: 270, height: 310, depth: 90 },
  covers: { front: "/cover.webp" },
  sideColor: "#182828",
  edgeColor: "#0e1818",
};

afterEach(() => {
  document.body.replaceChildren();
});

describe("mountGameBox without WebGL", () => {
  it("reports no-webgl instead of throwing, and adds nothing to the page", () => {
    const element = document.createElement("div");
    document.body.append(element);
    const onFailure = vi.fn();

    const handle = mountGameBox({ element, game, options: { onFailure } });

    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith("no-webgl");
    expect(element.childElementCount).toBe(0);
    expect(() => handle.update(game)).not.toThrow();
    expect(() => handle.step("turn-left")).not.toThrow();
    expect(() => handle.unmount()).not.toThrow();
    expect(onFailure).toHaveBeenCalledTimes(1);
  });

  it("does not throw when the caller gave no failure callback", () => {
    const element = document.createElement("div");
    expect(() => mountGameBox({ element, game })).not.toThrow();
  });
});
