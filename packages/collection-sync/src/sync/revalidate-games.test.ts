import { describe, expect, it } from "vitest";
import {
  FakeRevalidateTimeoutError,
  RecordingLogger,
  RecordingRevalidate,
} from "../testing/bgg-fakes.ts";
import {
  REVALIDATION_BUDGET_MILLISECONDS,
  type RevalidateGame,
  revalidateGames,
} from "./revalidate-games.ts";

function ids(count: number): number[] {
  return [...Array(count).keys()].map((index) => index + 1);
}

describe("revalidateGames", () => {
  it("asks for each game once and logs nothing when every request succeeds", async () => {
    const web = new RecordingRevalidate();
    const logger = new RecordingLogger();

    const result = await revalidateGames({
      bggIds: ids(10),
      revalidate: web.revalidate,
      logger,
    });

    expect(web.bggGameIds.sort((first, second) => first - second)).toEqual(
      ids(10)
    );
    expect(result).toEqual({
      revalidated: 10,
      failed: 0,
      timedOut: 0,
      skipped: 0,
      stopped: false,
    });
    expect(logger.warnings).toEqual([]);
  });

  it("asks for nothing when no game changed", async () => {
    const web = new RecordingRevalidate();

    expect(
      await revalidateGames({
        bggIds: [],
        revalidate: web.revalidate,
        logger: new RecordingLogger(),
      })
    ).toEqual({
      revalidated: 0,
      failed: 0,
      timedOut: 0,
      skipped: 0,
      stopped: false,
    });
    expect(web.bggGameIds).toEqual([]);
  });

  it("carries on past a failed request, and logs the failures once without throwing", async () => {
    const logger = new RecordingLogger();
    const revalidate = ({ bggGameId }: { bggGameId: number }) =>
      bggGameId === 3
        ? Promise.reject(new Error("Revalidate failed with 500"))
        : Promise.resolve();

    const result = await revalidateGames({
      bggIds: ids(12),
      revalidate,
      logger,
    });

    expect(result).toEqual({
      revalidated: 11,
      failed: 1,
      timedOut: 0,
      skipped: 0,
      stopped: false,
    });
    expect(logger.warnings).toEqual([
      {
        message: "Revalidating the game pages failed",
        fields: {
          failed: 1,
          timedOut: 0,
          skipped: 0,
          error: "Revalidate failed with 500",
        },
      },
    ]);
  });

  it("skips the rest once every request of a group fails", async () => {
    const web = new RecordingRevalidate();
    web.failWith(new Error("fetch failed"));
    const logger = new RecordingLogger();

    const result = await revalidateGames({
      bggIds: ids(20),
      revalidate: web.revalidate,
      logger,
    });

    expect(web.bggGameIds).toHaveLength(8);
    expect(result).toEqual({
      revalidated: 0,
      failed: 8,
      timedOut: 0,
      skipped: 12,
      stopped: true,
    });
    expect(logger.warnings).toHaveLength(1);
  });

  it("skips the rest once both requests of a group of two fail", async () => {
    const web = new RecordingRevalidate();
    web.failWith(new Error("fetch failed"));

    const result = await revalidateGames({
      bggIds: ids(2),
      revalidate: web.revalidate,
      logger: new RecordingLogger(),
    });

    expect(result).toEqual({
      revalidated: 0,
      failed: 2,
      timedOut: 0,
      skipped: 0,
      stopped: true,
    });
  });

  it("does not take the web as down when the one request of a group of one fails", async () => {
    const web = new RecordingRevalidate();
    web.failWith(new Error("Revalidate failed with 500"));
    const logger = new RecordingLogger();

    const result = await revalidateGames({
      bggIds: ids(1),
      revalidate: web.revalidate,
      logger,
    });

    expect(web.bggGameIds).toEqual([1]);
    expect(result).toEqual({
      revalidated: 0,
      failed: 1,
      timedOut: 0,
      skipped: 0,
      stopped: false,
    });
    expect(logger.warnings).toHaveLength(1);
  });

  it("still takes the web as slow when the one request of a group of one times out", async () => {
    const web = new RecordingRevalidate();
    web.failGame({ bggGameId: 1, error: new FakeRevalidateTimeoutError() });

    const result = await revalidateGames({
      bggIds: ids(1),
      revalidate: web.revalidate,
      logger: new RecordingLogger(),
    });

    expect(result).toEqual({
      revalidated: 0,
      failed: 1,
      timedOut: 1,
      skipped: 0,
      stopped: true,
    });
  });

  it("skips the rest once one request of a group times out, and logs it without throwing", async () => {
    const web = new RecordingRevalidate();
    web.failGame({ bggGameId: 3, error: new FakeRevalidateTimeoutError() });
    const logger = new RecordingLogger();

    const result = await revalidateGames({
      bggIds: ids(20),
      revalidate: web.revalidate,
      logger,
    });

    expect(web.bggGameIds).toEqual(ids(8));
    expect(result).toEqual({
      revalidated: 7,
      failed: 1,
      timedOut: 1,
      skipped: 12,
      stopped: true,
    });
    expect(logger.warnings).toEqual([
      {
        message: "Revalidating the game pages failed",
        fields: {
          failed: 1,
          timedOut: 1,
          skipped: 12,
          error: "Revalidate got no answer in 10000 ms",
        },
      },
    ]);
  });

  it("skips nothing when the timeout is in the last group", async () => {
    const web = new RecordingRevalidate();
    web.failGame({ bggGameId: 10, error: new FakeRevalidateTimeoutError() });

    const result = await revalidateGames({
      bggIds: ids(10),
      revalidate: web.revalidate,
      logger: new RecordingLogger(),
    });

    expect(web.bggGameIds).toEqual(ids(10));
    expect(result).toEqual({
      revalidated: 9,
      failed: 1,
      timedOut: 1,
      skipped: 0,
      stopped: true,
    });
  });

  it("carries on past a failure that is not a timeout, even with the same message", async () => {
    const web = new RecordingRevalidate();
    web.failGame({
      bggGameId: 3,
      error: new Error("Revalidate got no answer in 10000 ms"),
    });

    const result = await revalidateGames({
      bggIds: ids(20),
      revalidate: web.revalidate,
      logger: new RecordingLogger(),
    });

    expect(web.bggGameIds).toHaveLength(20);
    expect(result).toEqual({
      revalidated: 19,
      failed: 1,
      timedOut: 0,
      skipped: 0,
      stopped: false,
    });
  });

  it("sends no further group once the stop signal aborts, and counts the rest as skipped", async () => {
    const web = new RecordingRevalidate();
    const stopping = new AbortController();
    const logger = new RecordingLogger();
    const revalidate: RevalidateGame = async ({ bggGameId }) => {
      await web.revalidate({ bggGameId });
      if (bggGameId === 8) {
        stopping.abort();
      }
    };

    const result = await revalidateGames({
      bggIds: ids(20),
      revalidate,
      logger,
      abortSignal: stopping.signal,
    });

    expect(web.bggGameIds).toEqual(ids(8));
    expect(result).toEqual({
      revalidated: 8,
      failed: 0,
      timedOut: 0,
      skipped: 12,
      stopped: false,
    });
    expect(logger.warnings).toEqual([
      {
        message: "Revalidating the game pages stopped before the last",
        fields: { revalidated: 8, skipped: 12 },
      },
    ]);
  });

  it.each([
    { elapsed: REVALIDATION_BUDGET_MILLISECONDS - 1, sent: 20, skipped: 0 },
    { elapsed: REVALIDATION_BUDGET_MILLISECONDS, sent: 8, skipped: 12 },
  ])(
    "sends $sent of 20 when the first group took $elapsed ms, and logs the $skipped left out",
    async ({ elapsed, sent, skipped }) => {
      const web = new RecordingRevalidate();
      const logger = new RecordingLogger();

      const result = await revalidateGames({
        bggIds: ids(20),
        revalidate: web.revalidate,
        logger,
        now: () => new Date(web.bggGameIds.length === 0 ? 0 : elapsed),
      });

      expect(web.bggGameIds).toEqual(ids(sent));
      expect(result).toEqual({
        revalidated: sent,
        failed: 0,
        timedOut: 0,
        skipped,
        stopped: false,
      });
      expect(logger.warnings).toHaveLength(skipped === 0 ? 0 : 1);
    }
  );

  it("sends nothing when the stop signal aborted before the first group", async () => {
    const web = new RecordingRevalidate();

    const result = await revalidateGames({
      bggIds: ids(3),
      revalidate: web.revalidate,
      logger: new RecordingLogger(),
      abortSignal: AbortSignal.abort(),
    });

    expect(web.bggGameIds).toEqual([]);
    expect(result.skipped).toBe(3);
  });
});
