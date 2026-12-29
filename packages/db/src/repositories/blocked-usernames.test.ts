import { describe, expect, it } from "vitest";
import { resolveTestServerUrl, useTestDatabase } from "../testing/vitest.ts";
import { blockUsername, isUsernameBlocked } from "./blocked-usernames.ts";

const serverUrl = await resolveTestServerUrl();

describe.skipIf(serverUrl === undefined)("blocked usernames", () => {
  const database = useTestDatabase(serverUrl);

  it("blocks a username in any case, and only that one", async () => {
    await blockUsername(database(), { username: "Removed" });
    await blockUsername(database(), { username: "REMOVED" });

    expect(await isUsernameBlocked(database(), { username: "removed" })).toBe(
      true
    );
    expect(await isUsernameBlocked(database(), { username: "someone" })).toBe(
      false
    );
  });
});
