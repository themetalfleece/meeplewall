import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { SEED_GAMES } from "../dev/seed-data.ts";
import { notFoundUsernames } from "../schema/not-found-usernames.ts";
import { resolveTestServerUrl, useTestDatabase } from "../testing/vitest.ts";
import { getCollectionByUsername, upsertCollection } from "./collections.ts";
import { upsertGame } from "./games.ts";
import {
  deleteExpiredUnknownUsernames,
  isUsernameUnknown,
  recordUnknownUsername,
} from "./not-found-usernames.ts";
import { findUser } from "./users.ts";

const serverUrl = await resolveTestServerUrl();

const HOUR = 60 * 60;

describe.skipIf(serverUrl === undefined)("not-found usernames", () => {
  const database = useTestDatabase(serverUrl);

  async function age({
    username,
    seconds,
  }: {
    username: string;
    seconds: number;
  }) {
    await database()
      .update(notFoundUsernames)
      .set({ recordedAt: sql`now() - make_interval(secs => ${seconds})` })
      .where(eq(notFoundUsernames.username, username));
  }

  it("deletes a stored user with its collection and keeps only the lower-cased name", async () => {
    const [game] = SEED_GAMES;
    if (game === undefined) {
      throw new Error("The seed data has no game");
    }
    await upsertGame(database(), { game });
    await upsertCollection(database(), {
      username: "Gone",
      source: "xmlapi2",
      fetchedAt: new Date(),
      items: [{ bggGameId: game.id, sortIndex: 0 }],
    });

    await recordUnknownUsername(database(), { username: "Gone" });

    expect(await findUser(database(), { username: "gone" })).toBeUndefined();
    expect(
      await getCollectionByUsername(database(), { username: "gone" })
    ).toBeUndefined();
    expect(
      (await database().select().from(notFoundUsernames)).map(
        ({ username }) => username
      )
    ).toEqual(["gone"]);
  });

  it("reads a mark within its age in any case, and not one past it", async () => {
    await recordUnknownUsername(database(), { username: "ghost" });
    expect(
      await isUsernameUnknown(database(), {
        username: "GHOST",
        maxAgeSeconds: HOUR,
      })
    ).toBe(true);
    expect(
      await isUsernameUnknown(database(), {
        username: "other",
        maxAgeSeconds: HOUR,
      })
    ).toBe(false);

    await age({ username: "ghost", seconds: HOUR + 1 });

    expect(
      await isUsernameUnknown(database(), {
        username: "ghost",
        maxAgeSeconds: HOUR,
      })
    ).toBe(false);
  });

  it("renews a mark recorded again", async () => {
    await recordUnknownUsername(database(), { username: "ghost" });
    await age({ username: "ghost", seconds: HOUR + 1 });

    await recordUnknownUsername(database(), { username: "ghost" });

    expect(
      await isUsernameUnknown(database(), {
        username: "ghost",
        maxAgeSeconds: HOUR,
      })
    ).toBe(true);
  });

  it("deletes only the marks past their age", async () => {
    await recordUnknownUsername(database(), { username: "old" });
    await recordUnknownUsername(database(), { username: "new" });
    await age({ username: "old", seconds: HOUR + 1 });

    expect(
      await deleteExpiredUnknownUsernames(database(), { maxAgeSeconds: HOUR })
    ).toBe(1);
    expect(
      (await database().select().from(notFoundUsernames)).map(
        ({ username }) => username
      )
    ).toEqual(["new"]);
  });
});
