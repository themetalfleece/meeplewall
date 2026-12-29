import { describe, expect, it } from "vitest";
import {
  formatCount,
  formatCounted,
  formatRange,
  formatRating,
  formatWeight,
} from "./format";

const PLAYERS = { one: "player", other: "players" };
const MINUTES = { one: "min", other: "min" };

describe("formatRating", () => {
  it("shows a whole rating without decimals", () => {
    expect(formatRating(8)).toBe("8");
  });

  it("shows one decimal otherwise", () => {
    expect(formatRating(7.5)).toBe("7.5");
    expect(formatRating(7.04)).toBe("7.0");
  });
});

describe("formatRange", () => {
  it("shows both ends", () => {
    expect(formatRange({ min: 2, max: 4, unit: PLAYERS })).toBe(
      "2 to 4 players"
    );
  });

  it("collapses equal ends", () => {
    expect(formatRange({ min: 45, max: 45, unit: MINUTES })).toBe("45 min");
  });

  it("names one alone in the singular", () => {
    expect(formatRange({ min: 1, max: 1, unit: PLAYERS })).toBe("1 player");
    expect(formatRange({ min: 1, max: 2, unit: PLAYERS })).toBe(
      "1 to 2 players"
    );
  });

  it("shows the one known end", () => {
    expect(formatRange({ min: null, max: 5, unit: PLAYERS })).toBe("5 players");
  });

  it("orders reversed ends", () => {
    expect(formatRange({ min: 90, max: 30, unit: MINUTES })).toBe(
      "30 to 90 min"
    );
  });

  it("is null when neither end is known", () => {
    expect(formatRange({ min: null, max: null, unit: PLAYERS })).toBeNull();
  });
});

describe("formatWeight", () => {
  it("shows two decimals out of five", () => {
    expect(formatWeight(2.3456)).toBe("2.35 / 5");
  });
});

describe("formatCount", () => {
  it("groups thousands", () => {
    expect(formatCount(12345)).toBe("12,345");
    expect(formatCount(0)).toBe("0");
  });
});

describe("formatCounted", () => {
  it("puts the noun after its count, singular after one alone", () => {
    expect(formatCounted({ count: 0, noun: PLAYERS })).toBe("0 players");
    expect(formatCounted({ count: 1, noun: PLAYERS })).toBe("1 player");
    expect(formatCounted({ count: 1284, noun: PLAYERS })).toBe("1,284 players");
  });
});
