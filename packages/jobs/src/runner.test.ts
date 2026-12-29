import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineJob } from "./queue.ts";
import {
  defineTask,
  describeJobError,
  type JobContext,
  JobWorker,
  toCronItems,
} from "./runner.ts";

const CONTEXT: JobContext = {
  attempt: 1,
  maxAttempts: 2,
  isLastAttempt: false,
};

describe("defineTask", () => {
  const job = defineJob({
    name: "greet",
    payload: z.object({ name: z.string() }),
    maxAttempts: 2,
  });

  it("hands the handler the parsed payload", async () => {
    const seen: string[] = [];
    const task = defineTask(job, (payload) => {
      seen.push(payload.name);
      return Promise.resolve();
    });

    await task.run({ name: "alice" }, CONTEXT);

    expect(task.name).toBe("greet");
    expect(seen).toEqual(["alice"]);
  });

  it("rejects a payload that does not match the job's schema before the handler runs", async () => {
    let ran = false;
    const task = defineTask(job, () => {
      ran = true;
      return Promise.resolve();
    });

    await expect(task.run({ name: 7 }, CONTEXT)).rejects.toThrow();
    expect(ran).toBe(false);
  });
});

describe("describeJobError", () => {
  it("keeps a failed query's text and its cause, never its bound values", () => {
    const error = new DrizzleQueryError(
      "select * from bgg_users where bgg_username = $1",
      ["secret-username"],
      new Error('relation "bgg_users" does not exist')
    );

    expect(describeJobError(error)).toBe(
      'A database query failed: select * from bgg_users where bgg_username = $1; cause: relation "bgg_users" does not exist'
    );
  });

  it("names the cause's Postgres code beside it", () => {
    const cause = Object.assign(
      new Error("canceling statement due to statement timeout"),
      { code: "57014" }
    );
    const error = new DrizzleQueryError(
      "select * from bgg_users where bgg_username = $1",
      ["secret-username"],
      cause
    );

    expect(describeJobError(error)).toBe(
      "A database query failed: select * from bgg_users where bgg_username = $1; cause: canceling statement due to statement timeout (code 57014)"
    );
  });

  it("uses an error's message, and a thrown value's text", () => {
    expect(describeJobError(new Error("BGG answered 503"))).toBe(
      "BGG answered 503"
    );
    expect(describeJobError("plain")).toBe("plain");
  });
});

describe("toCronItems", () => {
  const job = defineJob({
    name: "retention",
    payload: z.object({}),
    maxAttempts: 2,
  });

  it("runs each schedule under its job's name, with no backfill and the job's attempts", () => {
    const [item] = toCronItems([{ job, match: "17 3 * * *" }]);

    expect(item?.task).toBe("retention");
    expect(item?.identifier).toBe("retention");
    expect(item?.options).toMatchObject({
      backfillPeriod: 0,
      jobKey: "retention",
      maxAttempts: 2,
    });
  });

  it("rejects a pattern cron cannot read", () => {
    expect(() => toCronItems([{ job, match: "every day" }])).toThrow();
  });
});

describe("JobWorker", () => {
  it("refuses a schedule whose job it has no task for", () => {
    const job = defineJob({
      name: "retention",
      payload: z.object({}),
      maxAttempts: 2,
    });
    const logger = { info() {}, warn() {}, error() {} };

    expect(
      () =>
        new JobWorker({
          connectionString: "postgres://unused",
          concurrency: 1,
          tasks: [],
          schedules: [{ job, match: "17 3 * * *" }],
          logger,
          reportError: () => {},
        })
    ).toThrow("The schedule of retention has no task in this worker");
  });
});
