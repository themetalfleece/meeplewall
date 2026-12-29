import type { BggGame } from "@meeplewall/db/schema/bgg-games";
import type { ImageAsset } from "@meeplewall/db/schema/image-assets";
import { describe, expect, it } from "vitest";
import {
  type GameBoxView,
  PLACEHOLDER_COVER_PATH,
  resolveGameImages,
  toGameBoxInput,
  toGameBoxView,
} from "./game-view";

const PUBLIC_BASE_URL = "https://cdn.example.com/bucket";
const RAW = {
  imageUrlRaw: "https://cf.geekdo-images.com/original.jpg",
  thumbUrlRaw: "https://cf.geekdo-images.com/thumb.jpg",
};

function asset(overrides: Partial<ImageAsset>): ImageAsset {
  return {
    id: 1,
    bggGameId: 13,
    kind: "cover",
    storageKey: "covers/13.abc.webp",
    contentType: "image/webp",
    width: 1024,
    height: 768,
    byteSize: 1_000,
    sideColor: "#aa3322",
    edgeColor: "#221100",
    createdAt: new Date("2026-10-18T00:00:00.000Z"),
    ...overrides,
  };
}

describe("resolveGameImages", () => {
  it("uses the processed assets when both exist", () => {
    const images = resolveGameImages({
      game: RAW,
      assets: [
        asset({}),
        asset({ kind: "thumb", storageKey: "covers/13.abc.thumb.webp" }),
      ],
      publicBaseUrl: PUBLIC_BASE_URL,
    });

    expect(images).toEqual({
      coverUrl: "https://cdn.example.com/bucket/covers/13.abc.webp",
      thumbUrl: "https://cdn.example.com/bucket/covers/13.abc.thumb.webp",
      processedCoverUrl: "https://cdn.example.com/bucket/covers/13.abc.webp",
      originalUrl: RAW.imageUrlRaw,
      sideColor: "#aa3322",
      edgeColor: "#221100",
    });
  });

  it("falls back to BGG's URLs and no colours before anything is processed", () => {
    expect(
      resolveGameImages({
        game: RAW,
        assets: [],
        publicBaseUrl: PUBLIC_BASE_URL,
      })
    ).toEqual({
      coverUrl: RAW.imageUrlRaw,
      thumbUrl: RAW.thumbUrlRaw,
      processedCoverUrl: null,
      originalUrl: RAW.imageUrlRaw,
      sideColor: null,
      edgeColor: null,
    });
  });

  it("takes the colours from the thumb when only the thumb is processed", () => {
    const images = resolveGameImages({
      game: RAW,
      assets: [
        asset({ kind: "thumb", sideColor: "#010203", edgeColor: "#040506" }),
      ],
      publicBaseUrl: PUBLIC_BASE_URL,
    });

    expect(images).toMatchObject({
      coverUrl: RAW.imageUrlRaw,
      processedCoverUrl: null,
      sideColor: "#010203",
      edgeColor: "#040506",
    });
  });

  it("uses the processed cover as the thumb when BGG has no thumb", () => {
    const images = resolveGameImages({
      game: { imageUrlRaw: RAW.imageUrlRaw, thumbUrlRaw: null },
      assets: [asset({})],
      publicBaseUrl: PUBLIC_BASE_URL,
    });

    expect(images.thumbUrl).toBe(
      "https://cdn.example.com/bucket/covers/13.abc.webp"
    );
  });

  it("has no images for a game BGG has no image of", () => {
    const images = resolveGameImages({
      game: { imageUrlRaw: null, thumbUrlRaw: null },
      assets: [],
      publicBaseUrl: PUBLIC_BASE_URL,
    });

    expect(images).toMatchObject({ coverUrl: null, thumbUrl: null });
  });
});

type StoredBox = Parameters<typeof toGameBoxView>[0]["game"];

const MEASURED_BOX: StoredBox = {
  imageUrlRaw: RAW.imageUrlRaw,
  coverGaveUpAt: null,
  packageShape: "box",
  packageShapeParams: null,
  boxWidthMm: 221,
  boxHeightMm: 296,
  boxDepthMm: 70,
  boxSizeSource: "measured",
};

function boxView({
  game = {},
  assets = [asset({})],
}: {
  game?: Partial<StoredBox>;
  assets?: ImageAsset[];
}): GameBoxView {
  const stored: StoredBox = { ...MEASURED_BOX, ...game };

  return toGameBoxView({
    game: stored,
    assets,
    images: resolveGameImages({
      game: { imageUrlRaw: stored.imageUrlRaw, thumbUrlRaw: null },
      assets,
      publicBaseUrl: PUBLIC_BASE_URL,
    }),
    publicBaseUrl: PUBLIC_BASE_URL,
  });
}

function shapeOf(
  packageShape: BggGame["packageShape"],
  packageShapeParams: BggGame["packageShapeParams"] = null
): GameBoxView["shape"] {
  return boxView({ game: { packageShape, packageShapeParams } }).shape;
}

describe("toGameBoxView", () => {
  it("takes the stored shape and size, and a measured size is not estimated", () => {
    expect(boxView({})).toEqual({
      shape: { kind: "box" },
      size: { width: 221, height: 296, depth: 70 },
      sizeEstimated: false,
      front: {
        kind: "cover",
        url: "https://cdn.example.com/bucket/covers/13.abc.webp",
        aspect: 1024 / 768,
        srcSet: undefined,
      },
      frontAspect: 296 / 221,
      sideColor: "#aa3322",
      edgeColor: "#221100",
    });
  });

  it("marks a size the category and weight estimate gave as estimated", () => {
    expect(
      boxView({ game: { boxSizeSource: "estimated" } }).sizeEstimated
    ).toBe(true);
  });

  it("does not mark an estimated size as estimated once a hand edit leaves it without a side", () => {
    const view = boxView({
      game: { boxSizeSource: "estimated", boxDepthMm: null },
    });

    expect(view.size).toBeNull();
    expect(view.sizeEstimated).toBe(false);
    expect(
      boxView({ game: { boxSizeSource: "estimated" } }).sizeEstimated
    ).toBe(true);
  });

  it("does not mark a size set by hand, or stored before sizes had a source, as estimated", () => {
    expect(boxView({ game: { boxSizeSource: "manual" } }).sizeEstimated).toBe(
      false
    );
    expect(boxView({ game: { boxSizeSource: null } }).sizeEstimated).toBe(
      false
    );
  });

  it("has no size for a game nothing has sized yet, and shows it at its cover's proportions", () => {
    const view = boxView({
      game: { boxWidthMm: null, boxSizeSource: null },
    });

    expect(view.size).toBeNull();
    expect(view.frontAspect).toBe(1024 / 768);
  });

  it("draws a game whose shape was never stored as a box", () => {
    expect(shapeOf(null)).toEqual({ kind: "box" });
  });

  it("draws each stored shape as the renderer's shape", () => {
    expect(shapeOf("rect-tin")).toEqual({ kind: "rect-tin" });
    expect(shapeOf("foil-bag")).toEqual({ kind: "foil-bag" });
    expect(shapeOf("rect-tin", { cornerRadius: 0.155 })).toEqual({
      kind: "rect-tin",
      cornerRadius: 0.155,
    });
    expect(
      shapeOf("box", {
        hangTab: {
          url: "https://cdn.example.com/tab.webp",
          heightFraction: 0.2,
        },
      })
    ).toEqual({
      kind: "box",
      hangTab: {
        url: "https://cdn.example.com/tab.webp",
        heightFraction: 0.2,
      },
    });
  });

  it("takes a tube's and a round tin's diameter and height from their params", () => {
    expect(shapeOf("tube", { diameter: 90, height: 150 })).toEqual({
      kind: "tube",
      diameter: 90,
      height: 150,
    });
    expect(shapeOf("round-tin", { diameter: 130, height: 45 })).toEqual({
      kind: "round-tin",
      diameter: 130,
      height: 45,
    });
  });

  it("gives a tube without params the shorter footprint side as its diameter and the longest side as its height", () => {
    expect(shapeOf("tube")).toEqual({
      kind: "tube",
      diameter: 70,
      height: 296,
    });
    expect(shapeOf("tube", { height: 150 })).toEqual({
      kind: "tube",
      diameter: 70,
      height: 150,
    });
  });

  it("gives a round tin without params the longest side as its diameter and the shortest side as its height", () => {
    expect(
      boxView({
        game: {
          packageShape: "round-tin",
          boxWidthMm: 130,
          boxHeightMm: 130,
          boxDepthMm: 50,
        },
      }).shape
    ).toEqual({ kind: "round-tin", diameter: 130, height: 50 });
    expect(shapeOf("round-tin", { height: 45 })).toEqual({
      kind: "round-tin",
      diameter: 296,
      height: 45,
    });
  });

  it("draws a pouch as a box until its cutout and outline are set", () => {
    expect(shapeOf("pouch")).toEqual({ kind: "box" });

    const outline = {
      aspect: 1.8,
      points: [
        [0.1, 0],
        [0.9, 0],
        [1, 1],
      ] satisfies [number, number][],
    };
    expect(
      shapeOf("pouch", { cutout: "https://cdn.example.com/cut.webp", outline })
    ).toEqual({
      kind: "pouch",
      cutout: "https://cdn.example.com/cut.webp",
      outline,
    });
  });

  it("shows a processed cover 400 px or more on its long side", () => {
    const view = boxView({ assets: [asset({ width: 300, height: 400 })] });

    expect(view.front).toEqual({
      kind: "cover",
      url: "https://cdn.example.com/bucket/covers/13.abc.webp",
      aspect: 300 / 400,
      srcSet: undefined,
    });
  });

  it("shows the title card for a processed cover under 400 px on its long side", () => {
    expect(
      boxView({ assets: [asset({ width: 399, height: 300 })] }).front
    ).toEqual({ kind: "card" });
  });

  it("waits for BGG's image while the image processor has not stored it", () => {
    expect(boxView({ assets: [] }).front).toEqual({ kind: "pending" });
  });

  it("shows the title card at once when BGG has no image", () => {
    expect(boxView({ game: { imageUrlRaw: null }, assets: [] }).front).toEqual({
      kind: "card",
    });
  });

  it("shows the title card at once for an image the processor gave up on, unless a cover is stored", () => {
    const game = { coverGaveUpAt: new Date("2026-12-20T00:00:00.000Z") };

    expect(boxView({ game, assets: [] }).front).toEqual({ kind: "card" });
    expect(boxView({ game }).front).toMatchObject({ kind: "cover" });
  });

  it("offers the cover in its stored sizes, narrowest first, leaving out one no narrower than the cover", () => {
    const thumb = asset({
      kind: "thumb",
      storageKey: "covers/13.abc.thumb.webp",
      width: 320,
      height: 240,
    });
    const medium = asset({
      kind: "medium",
      storageKey: "covers/13.abc.medium.webp",
      width: 640,
      height: 480,
    });

    expect(boxView({ assets: [asset({}), medium, thumb] }).front).toMatchObject(
      {
        srcSet:
          "https://cdn.example.com/bucket/covers/13.abc.thumb.webp 320w, https://cdn.example.com/bucket/covers/13.abc.medium.webp 640w, https://cdn.example.com/bucket/covers/13.abc.webp 1024w",
      }
    );
    expect(
      boxView({
        assets: [
          asset({ width: 500, height: 375 }),
          asset({
            kind: "medium",
            storageKey: "covers/13.abc.medium.webp",
            width: 500,
            height: 375,
          }),
        ],
      }).front
    ).toMatchObject({ srcSet: undefined });
  });

  it("stands a box on its long side for a landscape cover, and upright for a portrait one or a card", () => {
    expect(boxView({}).frontAspect).toBe(296 / 221);
    expect(
      boxView({ assets: [asset({ width: 600, height: 800 })] }).frontAspect
    ).toBe(221 / 296);
    expect(
      boxView({ game: { imageUrlRaw: null }, assets: [] }).frontAspect
    ).toBe(221 / 296);
  });

  it("draws a tube's front at its diameter over its height, and a round lid square", () => {
    expect(
      boxView({
        game: {
          packageShape: "tube",
          packageShapeParams: { diameter: 90, height: 150 },
        },
      }).frontAspect
    ).toBe(90 / 150);
    expect(boxView({ game: { packageShape: "round-tin" } }).frontAspect).toBe(
      1
    );
  });

  it("draws a pouch's front at its outline's proportions, sized or not, whatever its cover", () => {
    const pouch = {
      packageShape: "pouch",
      packageShapeParams: {
        cutout: "https://cdn.example.com/cut.webp",
        outline: {
          aspect: 1.8,
          points: [
            [0.1, 0],
            [0.9, 0],
            [1, 1],
          ],
        },
      },
    } satisfies Partial<StoredBox>;

    expect(boxView({ game: pouch }).frontAspect).toBe(1.8);
    expect(
      boxView({ game: { ...pouch, boxWidthMm: null, boxSizeSource: null } })
        .frontAspect
    ).toBe(1.8);
    expect(
      boxView({
        game: { ...pouch, boxWidthMm: null, boxSizeSource: null },
        assets: [asset({ width: 600, height: 800 })],
      }).frontAspect
    ).toBe(1.8);
  });

  it("fills the sides with neutral colours until the cover's are sampled", () => {
    const view = boxView({ assets: [] });

    expect(view.sideColor).toMatch(/^#[0-9a-f]{6}$/);
    expect(view.edgeColor).toMatch(/^#[0-9a-f]{6}$/);
  });
});

describe("toGameBoxInput", () => {
  it("hands the renderer the shape, the size, the front and the cover's own aspect", () => {
    const view = boxView({});

    expect(
      toGameBoxInput({
        box: view,
        size: { width: 221, height: 296, depth: 70 },
        front: "https://cdn.example.com/bucket/covers/13.abc.webp",
      })
    ).toEqual({
      shape: { kind: "box" },
      size: { width: 221, height: 296, depth: 70 },
      covers: { front: "https://cdn.example.com/bucket/covers/13.abc.webp" },
      sideColor: "#aa3322",
      edgeColor: "#221100",
      coverAspect: 1024 / 768,
    });
  });

  it("stands the placeholder's box as the flat view does, since the placeholder is square", () => {
    const view = boxView({ assets: [] });

    const input = toGameBoxInput({
      box: view,
      size: { width: 221, height: 296, depth: 70 },
      front: PLACEHOLDER_COVER_PATH,
    });

    expect(input.coverAspect).toBe(221 / 296);
  });

  it("stands a pouch by its outline, not by its processed cover, as its flat view does", () => {
    const pouch = {
      packageShape: "pouch",
      packageShapeParams: {
        cutout: "https://cdn.example.com/cut.webp",
        outline: {
          aspect: 0.6,
          points: [
            [0.1, 0],
            [0.9, 0],
            [1, 1],
          ],
        },
      },
    } satisfies Partial<StoredBox>;
    const size = { width: 221, height: 296, depth: 70 };

    // A landscape cover would stand the pouch on its long side.
    const processed = toGameBoxInput({
      box: boxView({ game: pouch }),
      size,
      front: "https://cdn.example.com/cut.webp",
    });
    const pending = toGameBoxInput({
      box: boxView({ game: pouch, assets: [] }),
      size,
      front: "https://cdn.example.com/cut.webp",
    });

    expect(processed.coverAspect).toBe(0.6);
    expect(pending.coverAspect).toBe(0.6);
  });

  it("leaves the aspect to the renderer for a title card, which always stands upright", () => {
    const view = boxView({ game: { imageUrlRaw: null }, assets: [] });

    const input = toGameBoxInput({
      box: view,
      size: { width: 221, height: 296, depth: 70 },
      front: {
        name: "CATAN",
        year: 1995,
        background: "#c4473d",
        ink: "#ffffff",
      },
    });

    expect(input.coverAspect).toBeUndefined();
  });
});
