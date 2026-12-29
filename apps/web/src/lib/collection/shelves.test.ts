import type { ShelfFlags } from "@meeplewall/db/shelves";
import { describe, expect, it } from "vitest";
import { chosenShelfOf, shelfFromSlug, shelfLabel, shelfSlug } from "./shelves";

const NO_FLAGS: ShelfFlags = {
  owned: false,
  preordered: false,
  wishlist: false,
  wantToBuy: false,
  wantToPlay: false,
  wantInTrade: false,
  forTrade: false,
  previouslyOwned: false,
};

describe("shelfFromSlug", () => {
  it.each([
    ["owned", "owned"],
    ["wishlist", "wishlist"],
    ["want-to-play", "wantToPlay"],
    ["previously-owned", "previouslyOwned"],
  ])("reads %s as %s", (slug, shelf) => {
    expect(shelfFromSlug(slug)).toBe(shelf);
  });

  it("names no shelf for a column name, an inherited key or an empty value", () => {
    expect(shelfFromSlug("wantToPlay")).toBeNull();
    expect(shelfFromSlug("toString")).toBeNull();
    expect(shelfFromSlug("")).toBeNull();
  });
});

describe("shelfSlug", () => {
  it("round-trips through shelfFromSlug", () => {
    expect(shelfSlug("wantToBuy")).toBe("want-to-buy");
    expect(shelfFromSlug(shelfSlug("wantToBuy"))).toBe("wantToBuy");
  });
});

describe("shelfLabel", () => {
  it("names a shelf for people", () => {
    expect(shelfLabel("preordered")).toBe("Pre-ordered");
  });
});

describe("chosenShelfOf", () => {
  it("takes the first chosen shelf the game sits on, in shelf order", () => {
    const flags = { ...NO_FLAGS, wishlist: true, previouslyOwned: true };

    expect(
      chosenShelfOf({ card: { flags }, shelves: ["owned", "previouslyOwned"] })
    ).toBe("previouslyOwned");
    expect(
      chosenShelfOf({
        card: { flags },
        shelves: ["wishlist", "previouslyOwned"],
      })
    ).toBe("wishlist");
  });

  it("takes the first of all the game's shelves while none is chosen", () => {
    const flags = { ...NO_FLAGS, wishlist: true, previouslyOwned: true };

    expect(chosenShelfOf({ card: { flags }, shelves: [] })).toBe("wishlist");
    expect(
      chosenShelfOf({ card: { flags: NO_FLAGS }, shelves: [] })
    ).toBeNull();
  });

  it("takes none for a game on none of the chosen shelves, as a context entry is", () => {
    expect(
      chosenShelfOf({
        card: { flags: { ...NO_FLAGS, previouslyOwned: true } },
        shelves: ["owned"],
      })
    ).toBeNull();
  });
});
