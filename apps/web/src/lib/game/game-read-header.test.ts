import { describe, expect, it } from "vitest";
import { GAME_READ_HEADER, gameReadStateOf } from "./game-read-header";

describe("gameReadStateOf", () => {
  it.each(["stored", "missing", "unread", "unanswered"])(
    "reads %j as the proxy set it",
    (value) => {
      expect(gameReadStateOf(new Headers({ [GAME_READ_HEADER]: value }))).toBe(
        value
      );
    }
  );

  it.each([
    { name: "no header", headers: new Headers() },
    {
      name: "an empty value",
      headers: new Headers({ [GAME_READ_HEADER]: "" }),
    },
    {
      name: "a value the proxy never sets",
      headers: new Headers({ [GAME_READ_HEADER]: "Missing" }),
    },
  ])("reads $name as unread, so the page makes its own read", ({ headers }) => {
    expect(gameReadStateOf(headers)).toBe("unread");
  });
});
