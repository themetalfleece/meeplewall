import { describe, expect, it } from "vitest";
import { estimateBoxSize, FAMILY_BOX_SIZE_MM } from "./box-estimate.ts";

const WARGAME = { widthMm: 229, heightMm: 305, depthMm: 51 };
const STRATEGY = { widthMm: 297, heightMm: 297, depthMm: 72 };
const FAMILY = { widthMm: 265, heightMm: 265, depthMm: 70 };
const PARTY_OR_CARD = { widthMm: 130, heightMm: 185, depthMm: 45 };
const CHILDRENS = { widthMm: 230, heightMm: 230, depthMm: 60 };

describe("estimateBoxSize", () => {
  it.each([
    ["Wargame", 3, WARGAME],
    ["Economic", 3, STRATEGY],
    ["Abstract Strategy", 2, FAMILY],
    ["Party Game", 1.5, PARTY_OR_CARD],
    ["Card Game", 1.5, PARTY_OR_CARD],
    ["Children's Game", 1.2, CHILDRENS],
  ])(
    "gives a %s of weight %d its row's typical box",
    (category, weight, size) => {
      expect(estimateBoxSize({ categories: [category], weight })).toEqual(size);
    }
  );

  it("takes the first row in the order wargame, strategy, family, party or card, children's", () => {
    expect(
      estimateBoxSize({ categories: ["Card Game", "Wargame"], weight: null })
    ).toEqual(WARGAME);
    expect(
      estimateBoxSize({ categories: ["Puzzle", "Economic"], weight: null })
    ).toEqual(STRATEGY);
    expect(
      estimateBoxSize({ categories: ["Card Game", "Puzzle"], weight: null })
    ).toEqual(FAMILY);
    expect(
      estimateBoxSize({
        categories: ["Children's Game", "Card Game"],
        weight: null,
      })
    ).toEqual(PARTY_OR_CARD);
  });

  it("gives a game with no categories, or none in the table, the family box", () => {
    expect(estimateBoxSize({ categories: [], weight: null })).toEqual(FAMILY);
    expect(
      estimateBoxSize({
        categories: ["Expansion for Base-game", "Medical"],
        weight: null,
      })
    ).toEqual(FAMILY);
  });

  it("leaves the row's box unscaled when BGG has no weight", () => {
    expect(estimateBoxSize({ categories: ["Wargame"], weight: null })).toEqual(
      WARGAME
    );
  });

  it("grows every side a tenth per weight point above typical, in whole millimetres", () => {
    expect(estimateBoxSize({ categories: ["Economic"], weight: 4 })).toEqual({
      widthMm: 327,
      heightMm: 327,
      depthMm: 79,
    });
  });

  it("shrinks every side a tenth per weight point below typical", () => {
    expect(
      estimateBoxSize({ categories: ["Abstract Strategy"], weight: 1 })
    ).toEqual({
      widthMm: 239,
      heightMm: 239,
      depthMm: 63,
    });
  });

  it("stops growing at a fifth over and shrinking at 15% under", () => {
    expect(estimateBoxSize({ categories: ["Card Game"], weight: 5 })).toEqual({
      widthMm: 156,
      heightMm: 222,
      depthMm: 54,
    });
    expect(estimateBoxSize({ categories: ["Economic"], weight: 1 })).toEqual({
      widthMm: 252,
      heightMm: 252,
      depthMm: 61,
    });
  });
});

describe("FAMILY_BOX_SIZE_MM", () => {
  it("is the family row's box, unscaled, as a game in no row with no weight takes it", () => {
    expect(FAMILY_BOX_SIZE_MM).toEqual(FAMILY);
    expect(FAMILY_BOX_SIZE_MM).toEqual(
      estimateBoxSize({ categories: [], weight: null })
    );
  });
});
