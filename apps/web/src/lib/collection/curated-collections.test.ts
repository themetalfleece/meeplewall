import { describe, expect, it } from "vitest";
import curatedCollectionsFile from "#curated-collections";
import {
  CURATED_COLLECTIONS,
  parseCuratedCollections,
} from "./curated-collections";

describe("parseCuratedCollections", () => {
  it("keeps the entries in the listed order", () => {
    expect(
      parseCuratedCollections([
        { username: "zed", blurb: "Last by name, first in the list." },
        { username: "first last", blurb: "A name with a space." },
        { username: "Alice", blurb: "Another." },
      ]).map((entry) => entry.username)
    ).toEqual(["zed", "first last", "Alice"]);
  });

  it("accepts an empty list", () => {
    expect(parseCuratedCollections([])).toEqual([]);
  });

  it.each([
    ["a list that is not an array", { username: "alice", blurb: "One." }],
    ["an entry with no blurb", [{ username: "alice" }]],
    ["an entry with a blank blurb", [{ username: "alice", blurb: "  " }]],
    [
      "an entry with a field the list does not have",
      [{ username: "alice", blurb: "One.", rank: 1 }],
    ],
    ["a username that is not text", [{ username: 7, blurb: "One." }]],
  ])("refuses %s", (_case, value) => {
    expect(() => parseCuratedCollections(value)).toThrow(
      "apps/web/curated-collections.json is invalid"
    );
  });

  it.each([
    ["an empty username", ""],
    ["a username with a slash", "bad/name"],
    ["a username with spaces around it", " alice "],
    ["a username past 50 characters", "a".repeat(51)],
    ["a username that starts with a dot", ".alice"],
  ])(
    "refuses %s, which the collection page would not read",
    (_case, username) => {
      expect(() =>
        parseCuratedCollections([{ username, blurb: "One." }])
      ).toThrow("Not a BGG username as the collection page reads one");
    }
  );

  it("refuses a username listed twice, in any case", () => {
    expect(() =>
      parseCuratedCollections([
        { username: "alice", blurb: "One." },
        { username: "Alice", blurb: "Two." },
      ])
    ).toThrow("Alice is listed twice");
  });
});

describe("CURATED_COLLECTIONS", () => {
  it("is the operator's file, checked as the module loads", () => {
    expect(CURATED_COLLECTIONS).toEqual(
      parseCuratedCollections(curatedCollectionsFile)
    );
  });
});
