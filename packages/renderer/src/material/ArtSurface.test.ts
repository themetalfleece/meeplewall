import { Texture } from "three";
import { describe, expect, it } from "vitest";
import { ArtSurface } from "./ArtSurface.js";

describe("ArtSurface", () => {
  it("has a map with and without artwork, so showing artwork needs no other program", () => {
    const surface = new ArtSurface({ materialParameters: {} });
    surface.setFallbackColor("#ff0000");
    const blank = surface.material.map;
    const { version } = surface.material;
    expect(blank).not.toBeNull();
    expect(surface.material.color.getHexString()).toBe("ff0000");

    const artwork = new Texture();
    surface.setTexture(artwork);
    expect(surface.material.map).toBe(artwork);
    expect(surface.material.color.getHexString()).toBe("ffffff");

    surface.setTexture(null);
    expect(surface.material.map).toBe(blank);
    expect(surface.material.version).toBe(version);
    surface.dispose();
  });
});
