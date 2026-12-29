import { describe, expect, it } from "vitest";
import { externalLinks } from "./external-links";

describe("externalLinks.bggGame", () => {
  it("links to the game on BGG", () => {
    expect(externalLinks.bggGame(13)).toBe(
      "https://boardgamegeek.com/boardgame/13"
    );
  });
});

describe("externalLinks.bggThing", () => {
  it("links to any kind of thing BGG lists under the id", () => {
    expect(externalLinks.bggThing(221005)).toBe(
      "https://boardgamegeek.com/thing/221005"
    );
  });
});

describe("externalLinks.bggCollection", () => {
  it("links to the user's collection on BGG, the name encoded", () => {
    expect(externalLinks.bggCollection("Ann Lee")).toBe(
      "https://boardgamegeek.com/collection/user/Ann%20Lee"
    );
  });
});
