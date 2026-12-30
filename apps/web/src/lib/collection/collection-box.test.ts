import { describe, expect, it } from "vitest";
import { collectionBoxOf } from "./collection-box";

const COVER_URL = "https://cdn.example.com/covers/13.abc.webp";
const THUMB_URL = "https://cdn.example.com/covers/13.abc.thumb.webp";
const MEDIUM_URL = "https://cdn.example.com/covers/13.abc.medium.webp";

type Game = Parameters<typeof collectionBoxOf>[0]["game"];

function game(overrides: Partial<Game> = {}): Game {
  return {
    imageUrlRaw: "https://cf.geekdo-images.com/13.jpg",
    coverGaveUpAt: null,
    packageShape: "box",
    packageShapeParams: null,
    boxWidthMm: 229,
    boxHeightMm: 305,
    boxDepthMm: 51,
    ...overrides,
  };
}

const COLORS = { sideColor: "#7a3b2e", edgeColor: "#49231b" };
const COVER = { width: 768, height: 1024, ...COLORS };
const THUMB = { url: THUMB_URL, width: 240 };
const MEDIUM = { url: MEDIUM_URL, width: 480 };
const SRC_SET = `${THUMB_URL} 240w, ${MEDIUM_URL} 480w, ${COVER_URL} 768w`;

describe("collectionBoxOf", () => {
  it("shows a processed cover in its stored sizes, the front upright at the box's sides", () => {
    expect(
      collectionBoxOf({
        game: game(),
        cover: COVER,
        coverUrl: COVER_URL,
        smaller: [THUMB, MEDIUM],
      })
    ).toEqual({
      front: { kind: "cover", url: COVER_URL, srcSet: SRC_SET },
      model: {
        shape: { kind: "box" },
        size: { width: 229, height: 305, depth: 51 },
        coverAspect: 0.75,
        ...COLORS,
      },
      frontWidthMm: 229,
      frontHeightMm: 305,
      spineWidthMm: 51,
      spineHeightMm: 305,
    });
  });

  it("lays a box with a landscape cover on its long side", () => {
    const box = collectionBoxOf({
      game: game(),
      cover: { width: 1024, height: 768, ...COLORS },
      coverUrl: COVER_URL,
      smaller: [],
    });

    expect(box.frontWidthMm).toBe(305);
    expect(box.frontHeightMm).toBe(229);
    expect(box.front).toEqual({
      kind: "cover",
      url: COVER_URL,
      srcSet: undefined,
    });
  });

  it.each([
    { name: "a wrong square size", boxWidthMm: 2250, boxHeightMm: 2250 },
    { name: "a wrong upright size", boxWidthMm: 3200, boxHeightMm: 3760 },
    { name: "a box a little too tall", boxWidthMm: 300, boxHeightMm: 450 },
    { name: "a wrong size lying down", boxWidthMm: 3760, boxHeightMm: 3200 },
  ])(
    "draws $name no larger than games come in, at its own proportions",
    ({ boxWidthMm, boxHeightMm }) => {
      const box = collectionBoxOf({
        game: game({ boxWidthMm, boxHeightMm, boxDepthMm: 90 }),
        cover: { width: boxWidthMm, height: boxHeightMm, ...COLORS },
        coverUrl: COVER_URL,
        smaller: [],
      });

      const front = [box.frontWidthMm, box.frontHeightMm];
      expect(Math.min(...front)).toBeLessThanOrEqual(320);
      expect(Math.max(...front)).toBeLessThanOrEqual(400);
      expect(box.frontWidthMm / box.frontHeightMm).toBeCloseTo(
        boxWidthMm / boxHeightMm
      );
      expect(box.spineHeightMm).toBeCloseTo(400);
      expect(box.spineWidthMm / box.spineHeightMm).toBeCloseTo(
        90 / Math.max(boxWidthMm, boxHeightMm)
      );
    }
  );

  it("keeps the size of a large box lying down", () => {
    const box = collectionBoxOf({
      game: game({ boxWidthMm: 267, boxHeightMm: 400, boxDepthMm: 90 }),
      cover: { width: 1200, height: 801, ...COLORS },
      coverUrl: COVER_URL,
      smaller: [],
    });

    expect(box.frontWidthMm).toBe(400);
    expect(box.frontHeightMm).toBe(267);
  });

  it("shows the placeholder while BGG's image waits to be processed, never BGG's own image", () => {
    const box = collectionBoxOf({
      game: game(),
      cover: undefined,
      coverUrl: null,
      smaller: [THUMB, MEDIUM],
    });

    expect(box.front).toEqual({ kind: "pending" });
  });

  it("shows the title card for a game with no image, or a cover too small to show", () => {
    expect(
      collectionBoxOf({
        game: game({ imageUrlRaw: null }),
        cover: undefined,
        coverUrl: null,
        smaller: [],
      }).front
    ).toEqual({ kind: "card" });
    expect(
      collectionBoxOf({
        game: game(),
        cover: { width: 200, height: 299, ...COLORS },
        coverUrl: COVER_URL,
        smaller: [THUMB, MEDIUM],
      }).front
    ).toEqual({ kind: "card" });
  });

  it("shows the title card at once for an image the processor gave up on, unless a cover is stored", () => {
    const gaveUp = game({ coverGaveUpAt: new Date("2026-12-20T00:00:00Z") });

    expect(
      collectionBoxOf({
        game: gaveUp,
        cover: undefined,
        coverUrl: null,
        smaller: [],
      }).front
    ).toEqual({ kind: "card" });
    expect(
      collectionBoxOf({
        game: gaveUp,
        cover: COVER,
        coverUrl: COVER_URL,
        smaller: [],
      }).front
    ).toEqual({ kind: "cover", url: COVER_URL, srcSet: undefined });
  });

  it("draws a game no sync has sized at the estimate's family box", () => {
    expect(
      collectionBoxOf({
        game: game({ boxWidthMm: null, boxHeightMm: 305, boxDepthMm: 51 }),
        cover: undefined,
        coverUrl: null,
        smaller: [],
      })
    ).toMatchObject({
      frontWidthMm: 265,
      frontHeightMm: 265,
      spineWidthMm: 70,
      spineHeightMm: 265,
    });
  });

  it("gives a tube and a round tin a front at their own proportions", () => {
    const tube = collectionBoxOf({
      game: game({
        packageShape: "tube",
        boxWidthMm: 80,
        boxHeightMm: 300,
        boxDepthMm: 80,
      }),
      cover: undefined,
      coverUrl: null,
      smaller: [],
    });
    const tin = collectionBoxOf({
      game: game({
        packageShape: "round-tin",
        boxWidthMm: 120,
        boxHeightMm: 120,
        boxDepthMm: 40,
      }),
      cover: undefined,
      coverUrl: null,
      smaller: [],
    });

    expect(tube).toMatchObject({
      frontWidthMm: 80,
      frontHeightMm: 300,
    });
    expect(tin).toMatchObject({
      frontWidthMm: 120,
      frontHeightMm: 120,
    });
  });

  it.each(["rect-tin", "foil-bag"] as const)(
    "gives a %s the front and the spine of a box its size",
    (packageShape) => {
      expect(
        collectionBoxOf({
          game: game({
            packageShape,
            boxWidthMm: 100,
            boxHeightMm: 150,
            boxDepthMm: 30,
          }),
          cover: undefined,
          coverUrl: null,
          smaller: [],
        })
      ).toMatchObject({
        frontWidthMm: 100,
        frontHeightMm: 150,
        spineWidthMm: 30,
        spineHeightMm: 150,
      });
    }
  );

  it("shows a pouch's cutout as its front, at its outline's proportions", () => {
    const box = collectionBoxOf({
      game: game({
        packageShape: "pouch",
        packageShapeParams: {
          cutout: "https://cdn.example.com/pouches/13.webp",
          outline: {
            aspect: 0.5,
            points: [
              [0, 0],
              [1, 0],
              [0.5, 1],
            ],
          },
        },
        boxWidthMm: 100,
        boxHeightMm: 200,
        boxDepthMm: 20,
      }),
      cover: COVER,
      coverUrl: COVER_URL,
      smaller: [THUMB, MEDIUM],
    });

    expect(box).toMatchObject({
      front: {
        kind: "cover",
        url: "https://cdn.example.com/pouches/13.webp",
      },
      frontWidthMm: 100,
      frontHeightMm: 200,
    });
  });

  it("stands a box's spine at its shortest side wide and its longest side tall, whichever side is stored as the depth", () => {
    expect(
      collectionBoxOf({
        game: game({ boxWidthMm: 300, boxHeightMm: 60, boxDepthMm: 220 }),
        cover: undefined,
        coverUrl: null,
        smaller: [],
      })
    ).toMatchObject({ spineWidthMm: 60, spineHeightMm: 300 });
  });

  it("hands the 3D box its sides' sampled colours, or the processor's dark grey before a cover has any", () => {
    expect(
      collectionBoxOf({
        game: game(),
        cover: COVER,
        coverUrl: COVER_URL,
        smaller: [THUMB, MEDIUM],
      }).model
    ).toMatchObject(COLORS);
    expect(
      collectionBoxOf({
        game: game(),
        cover: { ...COVER, sideColor: null, edgeColor: null },
        coverUrl: COVER_URL,
        smaller: [THUMB, MEDIUM],
      }).model
    ).toMatchObject({ sideColor: "#2a2a2e", edgeColor: "#1a1a1d" });
  });

  it("stands the 3D front at the cover's proportions, the pending front at the slot's, and a title card upright", () => {
    const pending = collectionBoxOf({
      game: game(),
      cover: undefined,
      coverUrl: null,
      smaller: [],
    });
    const card = collectionBoxOf({
      game: game({ imageUrlRaw: null }),
      cover: undefined,
      coverUrl: null,
      smaller: [],
    });

    expect(pending.model.coverAspect).toBeCloseTo(
      pending.frontWidthMm / pending.frontHeightMm
    );
    expect(card.model.coverAspect).toBeUndefined();
  });
});
