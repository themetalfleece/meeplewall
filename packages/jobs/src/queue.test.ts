import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineJob, JOB_PRIORITY } from "./queue.ts";

describe("defineJob", () => {
  it("refuses a job with a single attempt, so a job lost mid-run is always retried", () => {
    expect(() =>
      defineJob({ name: "once", payload: z.object({}), maxAttempts: 1 })
    ).toThrow(RangeError);
  });

  it("keeps a job with two or more attempts as declared", () => {
    const job = { name: "twice", payload: z.object({}), maxAttempts: 2 };

    expect(defineJob(job)).toBe(job);
  });
});

describe("JOB_PRIORITY", () => {
  it("orders a refresh, a new collection, a new game page, stale refetches, outdated refetches, new images, then missing sizes", () => {
    expect(
      Object.entries(JOB_PRIORITY)
        .sort(([, first], [, second]) => first - second)
        .map(([name]) => name)
    ).toEqual([
      "refresh",
      "newCollection",
      "newGamePage",
      "staleRefetch",
      "outdatedRefetch",
      "image",
      "imageBackfill",
    ]);
  });
});
