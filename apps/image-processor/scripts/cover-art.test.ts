import { listSeedCovers } from "@meeplewall/db/dev/seed-library";
import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { drawCover } from "./cover-art.ts";

const COVER = {
  id: 13,
  name: "Cities & Knights",
  designer: "A <Designer>",
  widthMm: 200,
  heightMm: 300,
};

describe("drawCover", () => {
  it("draws a game the same cover every time, and another game another one", () => {
    expect(drawCover(COVER)).toBe(drawCover(COVER));
    expect(drawCover({ ...COVER, id: 14 })).not.toBe(drawCover(COVER));
  });

  it("is an image in the shape of the box's front", async () => {
    const upright = await sharp(Buffer.from(drawCover(COVER))).metadata();
    const landscape = await sharp(
      Buffer.from(drawCover({ ...COVER, widthMm: 300, heightMm: 200 }))
    ).metadata();

    expect([upright.width, upright.height]).toEqual([800, 1200]);
    expect([landscape.width, landscape.height]).toEqual([1200, 800]);
  });

  it("draws a readable title for every seeded game", () => {
    for (const cover of listSeedCovers()) {
      const svg = drawCover(cover);
      const sizes = [
        ...svg.matchAll(/font-size="([\d.]+)" font-weight="800"/g),
      ].map((match) => Number(match[1]));

      // On a cover 1200 px tall or wide, so still legible at the thumbnail's 320.
      expect(Math.min(...sizes), cover.name).toBeGreaterThan(25);
    }
  });
});
