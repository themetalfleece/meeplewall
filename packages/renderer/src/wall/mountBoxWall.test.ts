// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { mountBoxWall } from "./mountBoxWall.js";

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  return {
    ...actual,
    WebGLRenderer: vi.fn(function WebGLRenderer() {
      throw new Error("Error creating WebGL context.");
    }),
  };
});

afterEach(() => {
  document.body.replaceChildren();
});

describe("mountBoxWall without WebGL", () => {
  it("reports no-webgl instead of throwing, and adds nothing to the page", () => {
    const container = document.createElement("div");
    document.body.append(container);
    const onFailure = vi.fn();
    const element = document.createElement("span");
    const onStatus = vi.fn();

    const handle = mountBoxWall({ container, options: { onFailure } });

    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(onFailure).toHaveBeenCalledWith("no-webgl");
    expect(container.childElementCount).toBe(0);
    expect(() =>
      handle.setBox({
        element,
        box: {
          game: {
            size: { width: 220, height: 300, depth: 70 },
            covers: { front: "/covers/catan.webp" },
            sideColor: "#182828",
            edgeColor: "#0e1818",
          },
          card: {
            name: "Catan",
            year: 1995,
            background: "#c4473d",
            ink: "#fff",
          },
          view: "grid",
        },
        onStatus,
      })
    ).not.toThrow();
    expect(onStatus).not.toHaveBeenCalled();
    expect(() => handle.setLifted({ element, lifted: true })).not.toThrow();
    expect(() => handle.removeBox(element)).not.toThrow();
    expect(() => handle.redraw()).not.toThrow();
    expect(() => handle.unmount()).not.toThrow();
  });
});
