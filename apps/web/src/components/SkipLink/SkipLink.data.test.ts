import { describe, expect, it } from "vitest";
import { skipTargetOf } from "./SkipLink.data";
import type { RouteParams } from "./SkipLink.types";

describe("skipTargetOf", () => {
  it("skips to the games on a collection", () => {
    expect(skipTargetOf({ uId: "Alice" })).toEqual({
      id: "collection-view",
      label: "Skip to the games",
    });
  });

  it("skips to the game's title with a game open in a collection", () => {
    expect(skipTargetOf({ uId: "Alice", gId: "13-catan" })).toEqual({
      id: "game-title-13",
      label: "Skip to the game",
    });
  });

  const elsewhere: { route: string; params: RouteParams }[] = [
    { route: "/", params: {} },
    { route: "/g/13-catan", params: { gId: "13-catan" } },
    { route: "/privacy", params: {} },
    { route: "/u/Alice/g/foo", params: { uId: "Alice", gId: "foo" } },
    // The proxy rewrites a removed name's collection to the root not-found page, whose route
    // has no params, while the browser's address is still `/u/removed-user`.
    { route: "the not-found page at a removed name's collection", params: {} },
  ];

  it.each(elsewhere)("skips to the main content on $route", ({ params }) => {
    expect(skipTargetOf(params)).toEqual({
      id: "main-content",
      label: "Skip to the content",
    });
  });
});
