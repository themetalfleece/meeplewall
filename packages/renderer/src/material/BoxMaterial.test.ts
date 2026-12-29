// @vitest-environment jsdom
import { MeshPhysicalMaterial, Texture } from "three";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoxMaterial } from "./BoxMaterial.js";

const { standIns } = vi.hoisted(() => {
  const recorded: Uint8Array[] = [];
  return { standIns: recorded };
});

// Records the pixels of each one-pixel texture, the faces' stand-in colours.
vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class RecordingDataTexture extends actual.DataTexture {
    constructor(
      ...parameters: ConstructorParameters<typeof actual.DataTexture>
    ) {
      super(...parameters);
      const [data, width, height] = parameters;
      if (data instanceof Uint8Array && width === 1 && height === 1)
        standIns.push(data);
    }
  }
  return { ...actual, DataTexture: RecordingDataTexture };
});

afterEach(() => {
  vi.restoreAllMocks();
  standIns.length = 0;
});

/** The stand-in colour as `#rrggbb`, from its recorded pixel. */
function standInHexes(): string[] {
  return standIns.map(
    (pixel) =>
      `#${Array.from(pixel.subarray(0, 3), (channel) =>
        channel.toString(16).padStart(2, "0")
      ).join("")}`
  );
}

describe("BoxMaterial", () => {
  it("paints a named colour and keeps going past one it cannot read", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const material = new BoxMaterial();
    expect(() =>
      material.setColors({ sideColor: "coral", edgeColor: "#0e1818" })
    ).not.toThrow();
    expect(() =>
      material.setColors({ sideColor: "oklch(0.6 0.1 30)", edgeColor: "" })
    ).not.toThrow();
  });

  it("paints a colour it cannot read as a tin, tube or bag does", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const unreadable = "oklch(0.6 0.1 30)";
    const tinFace = new MeshPhysicalMaterial();
    tinFace.color.set(unreadable);
    const material = new BoxMaterial();

    material.setColors({ sideColor: unreadable, edgeColor: "var(--edge)" });

    expect(standInHexes()).toEqual(
      Array.from({ length: 5 }, () => `#${tinFace.color.getHexString()}`)
    );
  });

  it("keeps a face's last readable colour past one it cannot read", () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const material = new BoxMaterial();

    material.setColors({ sideColor: "#182828", edgeColor: "#0e1818" });
    material.setColors({ sideColor: "oklch(0.6 0.1 30)", edgeColor: "" });

    expect(standInHexes()).toEqual([
      "#182828",
      "#0e1818",
      "#182828",
      "#182828",
      "#0e1818",
    ]);
  });

  it("starts as coated card", () => {
    const material = new BoxMaterial();
    expect(material.material.roughness).toBe(0.6);
    expect(material.material.bumpScale).toBe(0.9);
  });

  it("makes a tin glossier and smoother than card, and switches back", () => {
    const material = new BoxMaterial();

    material.setFinish("tin");
    expect(material.material.roughness).toBe(0.34);
    expect(material.material.bumpScale).toBe(0.4);

    material.setFinish("card");
    expect(material.material.roughness).toBe(0.6);
    expect(material.material.bumpScale).toBe(0.9);
  });

  it("draws a title card's front and its faces with no artwork at the card colour, and lights every printed face", () => {
    const material = new BoxMaterial();
    const art = new Texture(document.createElement("img"));
    material.setFace({ face: "back", texture: art });

    material.setColors({
      sideColor: "#c4473d",
      edgeColor: "#762b25",
      isTitleCard: true,
    });

    expect(material.isCardFace("front")).toBe(true);
    expect(material.isCardFace("spine")).toBe(true);
    expect(material.isCardFace("top")).toBe(true);
    expect(material.isCardFace("back")).toBe(false);

    material.setFace({ face: "back", texture: null });
    expect(material.isCardFace("back")).toBe(true);
  });

  it("lights every face of a box with a printed cover", () => {
    const material = new BoxMaterial();

    material.setColors({ sideColor: "#c4473d", edgeColor: "#762b25" });

    for (const face of ["front", "back", "spine", "top", "bottom"] as const) {
      expect(material.isCardFace(face)).toBe(false);
    }
  });
});
