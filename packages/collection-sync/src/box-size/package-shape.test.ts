import { describe, expect, it } from "vitest";
import { packageShapeFromFamilies } from "./package-shape.ts";

function families(...names: string[]) {
  return names.map((name, index) => ({ id: index + 1, name }));
}

describe("packageShapeFromFamilies", () => {
  it("is a box for a game with no families", () => {
    expect(packageShapeFromFamilies([])).toBe("box");
  });

  it("is a box when no family is a container", () => {
    expect(
      packageShapeFromFamilies(
        families("Theme: Pirates", "Components: Tin Miniatures", "Game: Tube")
      )
    ).toBe("box");
  });

  it("is a box for a container family that names none of the shapes", () => {
    expect(packageShapeFromFamilies(families("Containers: Boxes"))).toBe("box");
  });

  it.each([
    ["Containers: Tins", "rect-tin"],
    ["Containers: Tubes", "tube"],
    ["Containers: Bags", "foil-bag"],
    ["Containers: Pouches", "foil-bag"],
    ["containers: TINS", "rect-tin"],
    ["Containers: Round Tins", "round-tin"],
    ["Containers: Tin Boxes", "rect-tin"],
    ["Containers: Tin/Metal Box", "rect-tin"],
    ["Containers: Drawstring Bag", "foil-bag"],
    ["Containers: Zippered Pouch", "foil-bag"],
    ["Containers: Round Boxes", "box"],
    ["Containers: Unique Shape", "box"],
    ["Containers: Tube", "tube"],
    ["Containers: BAG", "foil-bag"],
    ["Containers: Pouch", "foil-bag"],
  ] as const)("reads %s as %s", (name, shape) => {
    expect(packageShapeFromFamilies(families("Theme: Pirates", name))).toBe(
      shape
    );
  });

  it.each([
    "Containers: Rotating Lids",
    "Containers: Setting Trays",
    "Containers: Tinted Boxes",
    "Containers: Baggage Crates",
    "Containers: Youtube Boxes",
  ])("finds no container word inside another word in %s", (name) => {
    expect(packageShapeFromFamilies(families(name))).toBe("box");
  });

  it("is a round tin for a tin that also has the round family, whatever BGG's order", () => {
    const names = ["Containers: Round Boxes", "Containers: Tin/Metal Box"];

    expect(packageShapeFromFamilies(families(...names))).toBe("round-tin");
    expect(packageShapeFromFamilies(families(...names.toReversed()))).toBe(
      "round-tin"
    );
  });

  it("rounds no tube or bag, and no tin for a round family that is not a container", () => {
    expect(
      packageShapeFromFamilies(
        families("Containers: Round Boxes", "Containers: Tubes")
      )
    ).toBe("tube");
    expect(
      packageShapeFromFamilies(
        families("Containers: Round Boxes", "Containers: Drawstring Bag")
      )
    ).toBe("foil-bag");
    expect(
      packageShapeFromFamilies(
        families("Mechanism: Round Table", "Containers: Tin/Metal Box")
      )
    ).toBe("rect-tin");
  });

  it("takes a tube over a tin over a bag, whatever BGG's order", () => {
    expect(
      packageShapeFromFamilies(
        families("Containers: Bags", "Containers: Tins", "Containers: Tubes")
      )
    ).toBe("tube");
    expect(
      packageShapeFromFamilies(
        families("Containers: Pouches", "Containers: Tins")
      )
    ).toBe("rect-tin");
  });
});
