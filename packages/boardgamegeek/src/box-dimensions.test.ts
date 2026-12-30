import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { crossCheckBoxSize, normaliseToCentimetres } from "./box-dimensions.ts";
import type { BggThing } from "./endpoints/thing.ts";
import { createBggThingClient } from "./endpoints/thing.ts";
import {
  FIXTURE_GAME_IDS,
  readLegacyBoxes,
  readThingFixture,
} from "./fixtures/fixtures.ts";
import { createPoliteHttpClient } from "./transport/http.ts";

/** The five fixture games, parsed by the `thing` client from the recorded XMLAPI2 answer. */
async function readFixtureThings(): Promise<Map<number, BggThing>> {
  vi.spyOn(globalThis, "fetch").mockResolvedValue(
    new Response(readThingFixture("games"))
  );
  const client = createBggThingClient({
    http: createPoliteHttpClient({ userAgent: "tests", requestsPerSecond: 10 }),
    token: "test-token",
  });
  const { things } = await client.fetchThings({
    bggIds: Object.values(FIXTURE_GAME_IDS),
  });
  vi.restoreAllMocks();

  return new Map(things.map((thing) => [thing.bggId, thing]));
}

type LegacyBox = ReturnType<typeof readLegacyBoxes>[string];

/** What a box check result is compared on, in the legacy report's terms. */
type ComparedBox = {
  size: { w: number; h: number; d: number };
  source: string;
  agreement: number;
  versionsWithDimensions: number;
};

/**
 * Where the box from XMLAPI2's editions moves away from the legacy report, and why. Every other
 * measured fixture game reproduces the legacy box exactly.
 */
const EXPECTED_DELTAS_FROM_LEGACY: Record<
  number,
  { box: ComparedBox; reason: string }
> = {
  [FIXTURE_GAME_IDS.codenames]: {
    box: {
      size: { w: 16.2, h: 23.2, d: 5.1 },
      source: "bgg-median",
      agreement: 0.98,
      versionsWithDimensions: 58,
    },
    reason:
      "XMLAPI2 serves every edition, where the legacy pipeline read only geekdo's first page " +
      "of 50: 25 more measured editions move the median depth from 5.0 to 5.1 cm.",
  },
};

function comparedLegacyBox(legacy: LegacyBox): ComparedBox {
  return {
    size: legacy.size,
    source: legacy.source,
    agreement: legacy.agreement,
    versionsWithDimensions: legacy.versionsWithDimensions,
  };
}

describe("normaliseToCentimetres", () => {
  it("reads a box whose largest side is 15 or less as inches", () => {
    expect(normaliseToCentimetres({ length: 10, width: 8, depth: 2 })).toEqual({
      width: 8 * 2.54,
      height: 10 * 2.54,
      depth: 2 * 2.54,
    });
  });

  it("keeps a box whose largest side is over 15 in centimetres", () => {
    expect(
      normaliseToCentimetres({ length: 29.5, width: 29.5, depth: 7 })
    ).toEqual({
      width: 29.5,
      height: 29.5,
      depth: 7,
    });
  });

  it("treats exactly 15 as inches", () => {
    expect(
      normaliseToCentimetres({ length: 15, width: 15, depth: 3 })?.height
    ).toBeCloseTo(38.1);
  });

  it("puts the longer face side in height whichever field it came in", () => {
    expect(normaliseToCentimetres({ length: 20, width: 30, depth: 5 })).toEqual(
      {
        width: 20,
        height: 30,
        depth: 5,
      }
    );
  });
});

describe("normaliseToCentimetres on sizes typed in millimetres", () => {
  it("reads whole numbers over 50 as millimetres typed as inches", () => {
    expect(
      normaliseToCentimetres({ length: 376, width: 320, depth: 180 })
    ).toEqual({ width: 32, height: 37.6, depth: 18 });
  });

  it("reads other numbers over 50 as millimetres BGG converted from centimetres", () => {
    const size = normaliseToCentimetres({
      length: 90.5512,
      width: 62.9921,
      depth: 17.7165,
    });

    expect(size?.width).toBeCloseTo(16);
    expect(size?.height).toBeCloseTo(23);
    expect(size?.depth).toBeCloseTo(4.5);
  });

  it("reads one fractional side among millimetres typed as inches", () => {
    const size = normaliseToCentimetres({
      length: 296,
      width: 296,
      depth: 70.5,
    });

    expect(size?.height).toBeCloseTo(29.6);
    expect(size?.depth).toBeCloseTo(7.05);
  });

  it("keeps a side of exactly 50 in centimetres", () => {
    expect(
      normaliseToCentimetres({ length: 50, width: 40, depth: 10 })
    ).toEqual({ width: 40, height: 50, depth: 10 });
  });

  it.each([
    ["too large in millimetres", { length: 3000, width: 3000, depth: 700 }],
    ["too small in millimetres", { length: 60, width: 60, depth: 10 }],
    ["with a slip in its depth", { length: 29.5, width: 29.5, depth: 70 }],
  ])("gives no size for one %s", (_case, dimensions) => {
    expect(normaliseToCentimetres(dimensions)).toBeNull();
  });

  it("counts an edition with no believable size as having no dimensions", () => {
    expect(
      crossCheckBoxSize({
        title: "Game",
        versions: [
          {
            name: "First edition",
            dimensions: { length: 3000, width: 3000, depth: 700 },
          },
        ],
      })
    ).toBeNull();
  });
});

describe("crossCheckBoxSize on XMLAPI2 editions", () => {
  let things = new Map<number, BggThing>();
  const legacyBoxes = Object.entries(readLegacyBoxes()).filter(
    ([, legacy]) => legacy.source !== "estimated"
  );

  beforeAll(async () => {
    things = await readFixtureThings();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  function estimate(bggId: number, title: string): ComparedBox | null {
    const result = crossCheckBoxSize({
      versions: things.get(bggId)?.versions ?? [],
      title,
    });
    if (result === null) {
      return null;
    }

    return {
      size: {
        w: result.size.width,
        h: result.size.height,
        d: result.size.depth,
      },
      source: result.source,
      agreement: result.agreement,
      versionsWithDimensions: result.versionsWithDimensions,
    };
  }

  it.each(legacyBoxes)(
    "matches the legacy enrichment for game %s, or its listed delta",
    (bggId, legacy) => {
      const expected =
        EXPECTED_DELTAS_FROM_LEGACY[Number(bggId)]?.box ??
        comparedLegacyBox(legacy);

      expect(estimate(Number(bggId), legacy.title)).toEqual(expected);
    }
  );

  it("lists a delta only for a game whose box really moved from the legacy report", () => {
    const legacy = readLegacyBoxes();

    for (const bggId of Object.keys(EXPECTED_DELTAS_FROM_LEGACY)) {
      const legacyBox = legacy[bggId];
      if (legacyBox === undefined) {
        throw new Error(`Game ${bggId} has no legacy box`);
      }
      expect(estimate(Number(bggId), legacyBox.title)).not.toEqual(
        comparedLegacyBox(legacyBox)
      );
    }
  });

  it("returns null for a game whose versions carry no dimensions", () => {
    expect(estimate(FIXTURE_GAME_IDS.wizWar, "Wiz-War")).toBeNull();
  });

  it("returns null for a game with no versions", () => {
    expect(crossCheckBoxSize({ versions: [], title: "Anything" })).toBeNull();
  });

  it("returns null when the only edition has a side that rounds to 0", () => {
    expect(
      crossCheckBoxSize({
        title: "Game",
        versions: [
          {
            name: "English",
            dimensions: { length: 11, width: 11, depth: 0.01 },
          },
        ],
      })
    ).toBeNull();
  });

  it("leaves an edition with a side that rounds to 0 out of the median", () => {
    const estimate = crossCheckBoxSize({
      title: "Game",
      versions: [
        {
          name: "English",
          dimensions: { length: 11, width: 11, depth: 0.01 },
        },
        {
          name: "German",
          dimensions: { length: 30, width: 30, depth: 7 },
        },
      ],
    });

    expect(estimate).toMatchObject({
      size: { height: 30, width: 30, depth: 7 },
      versionsUsed: 1,
      versionsWithDimensions: 1,
    });
  });

  it("drops a unit-misentered outlier from the median", () => {
    const estimate = crossCheckBoxSize({
      title: "Game",
      versions: [
        {
          name: "English",
          dimensions: { length: 30, width: 30, depth: 7 },
        },
        {
          name: "German",
          dimensions: { length: 30.2, width: 30, depth: 7 },
        },
        {
          name: "French",
          dimensions: { length: 29.8, width: 30, depth: 7 },
        },
        {
          name: "Mistyped",
          dimensions: { length: 19, width: 19, depth: 3 },
        },
      ],
    });

    expect(estimate).toMatchObject({
      size: { height: 30, width: 30, depth: 7 },
      versionsUsed: 3,
      versionsWithDimensions: 4,
    });
  });

  it("ignores size-variant editions for a standard title", () => {
    const estimate = crossCheckBoxSize({
      title: "Game",
      versions: [
        {
          name: "English",
          dimensions: { length: 30, width: 30, depth: 7 },
        },
        {
          name: "Game XXL",
          dimensions: { length: 40, width: 40, depth: 10 },
        },
      ],
    });

    expect(estimate).toMatchObject({
      source: "bgg-median",
      versionsUsed: 1,
      agreement: 1,
    });
  });

  it("falls back to every edition when all of them are size variants", () => {
    const estimate = crossCheckBoxSize({
      title: "Game",
      versions: [
        {
          name: "Game Deluxe",
          dimensions: { length: 40, width: 40, depth: 10 },
        },
      ],
    });

    expect(estimate).toMatchObject({
      source: "bgg-median",
      size: { height: 40 },
    });
  });

  it("uses the standard editions when a variant title has no matching edition", () => {
    const estimate = crossCheckBoxSize({
      title: "Game Mini",
      versions: [
        {
          name: "English",
          dimensions: { length: 30, width: 30, depth: 7 },
        },
      ],
    });

    expect(estimate).toMatchObject({
      source: "bgg-median",
      size: { height: 30 },
    });
  });

  it("prefers Greek editions for a Greek title", () => {
    const estimate = crossCheckBoxSize({
      title: "Κέλτες",
      versions: [
        {
          name: "English",
          dimensions: { length: 30, width: 30, depth: 7 },
        },
        {
          name: "Kaissa edition",
          dimensions: { length: 20, width: 20, depth: 5 },
        },
      ],
    });

    expect(estimate).toMatchObject({
      source: "bgg-greek-edition",
      size: { height: 20 },
    });
  });

  it("scores agreement below 1 when the used editions differ", () => {
    const estimate = crossCheckBoxSize({
      title: "Game",
      versions: [
        {
          name: "First",
          dimensions: { length: 20, width: 20, depth: 5 },
        },
        {
          name: "Second",
          dimensions: { length: 22, width: 20, depth: 5 },
        },
      ],
    });

    expect(estimate?.agreement).toBe(0.9);
  });
});
