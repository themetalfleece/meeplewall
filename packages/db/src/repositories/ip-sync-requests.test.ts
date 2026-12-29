import { and, eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { ipSyncRequests } from "../schema/ip-sync-requests.ts";
import { resolveTestServerUrl, useTestDatabase } from "../testing/vitest.ts";
import {
  deleteExpiredIpSyncRequests,
  recordIpSyncRequest,
  summarizeIpSyncRequests,
} from "./ip-sync-requests.ts";

const serverUrl = await resolveTestServerUrl();

const HOUR = 60 * 60;

describe.skipIf(serverUrl === undefined)("IP sync requests", () => {
  const database = useTestDatabase(serverUrl);

  async function age({
    ipHash,
    username,
    seconds,
  }: {
    ipHash: string;
    username: string;
    seconds: number;
  }) {
    await database()
      .update(ipSyncRequests)
      .set({ requestedAt: sql`now() - make_interval(secs => ${seconds})` })
      .where(
        and(
          eq(ipSyncRequests.ipHash, ipHash),
          eq(ipSyncRequests.username, username)
        )
      );
  }

  async function count({
    ipHash,
    excludingUsername = "",
  }: {
    ipHash: string;
    excludingUsername?: string;
  }) {
    const summary = await summarizeIpSyncRequests(database(), {
      ipHash,
      windowSeconds: HOUR,
      excludingUsername,
    });
    return summary.count;
  }

  it("counts each username once per IP, ignoring case, and only that IP's", async () => {
    await recordIpSyncRequest(database(), { ipHash: "a", username: "Alice" });
    await recordIpSyncRequest(database(), { ipHash: "a", username: "alice" });
    await recordIpSyncRequest(database(), { ipHash: "a", username: "bob" });
    await recordIpSyncRequest(database(), { ipHash: "b", username: "carol" });

    expect(await count({ ipHash: "a" })).toBe(2);
    expect(await count({ ipHash: "c" })).toBe(0);
  });

  it("leaves the name being asked for out of the count, ignoring case", async () => {
    await recordIpSyncRequest(database(), { ipHash: "a", username: "alice" });
    await recordIpSyncRequest(database(), { ipHash: "a", username: "bob" });

    expect(await count({ ipHash: "a", excludingUsername: "Alice" })).toBe(1);
  });

  it("reports, on the database clock, how long until the oldest counted request leaves the window, or null with none", async () => {
    await recordIpSyncRequest(database(), { ipHash: "a", username: "old" });
    await recordIpSyncRequest(database(), { ipHash: "a", username: "new" });
    await age({ ipHash: "a", username: "old", seconds: 600 });

    const summary = await summarizeIpSyncRequests(database(), {
      ipHash: "a",
      windowSeconds: HOUR,
      excludingUsername: "",
    });
    expect(summary.secondsUntilOldestLeaves).toBeGreaterThan(HOUR - 610);
    expect(summary.secondsUntilOldestLeaves).toBeLessThanOrEqual(HOUR - 600);
    expect(
      await summarizeIpSyncRequests(database(), {
        ipHash: "none",
        windowSeconds: HOUR,
        excludingUsername: "",
      })
    ).toEqual({ count: 0, secondsUntilOldestLeaves: null });
  });

  it("leaves a request older than the window out of the count, and deletes it", async () => {
    await recordIpSyncRequest(database(), { ipHash: "a", username: "old" });
    await recordIpSyncRequest(database(), { ipHash: "a", username: "new" });
    await age({ ipHash: "a", username: "old", seconds: HOUR + 1 });

    expect(await count({ ipHash: "a" })).toBe(1);
    expect(
      await deleteExpiredIpSyncRequests(database(), { maxAgeSeconds: HOUR })
    ).toBe(1);
    expect(
      (await database().select().from(ipSyncRequests)).map(
        ({ username }) => username
      )
    ).toEqual(["new"]);
  });
});
