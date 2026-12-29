import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import { defineJob, enqueueJob } from "@meeplewall/jobs/queue";
import { JsonLogger } from "@meeplewall/worker-runtime/logger";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { releaseGoneWorkersJobs } from "./gone-workers.ts";

const serverUrl = await resolveTestServerUrl();

const BGG_JOB = defineJob({
  name: "bgg",
  payload: z.object({ label: z.string() }),
  maxAttempts: 3,
});

const GRACE_MILLISECONDS = 1_000;

describe.skipIf(serverUrl === undefined)("releaseGoneWorkersJobs", () => {
  const database = useTestDatabase(serverUrl);
  const logger = new JsonLogger({ write: () => undefined, level: "error" });

  /**
   * Queues a job and marks it as `workerId` took it at `lockedAt`, as only the runner otherwise
   * can: the vendor skill allows this write to stage a job a worker left locked.
   */
  async function lockedJob({
    label,
    workerId,
    lockedAt,
  }: {
    label: string;
    workerId: string;
    lockedAt: Date;
  }) {
    await enqueueJob(database(), {
      job: BGG_JOB,
      payload: { label },
      jobKey: label,
      priority: 0,
      jobKeyMode: "replace",
    });
    await database().$client.query(
      `update graphile_worker._private_jobs
      set locked_at = $1, locked_by = $2, attempts = 1
      where key = $3`,
      [lockedAt.toISOString(), workerId, label]
    );
  }

  async function lockedBy(label: string): Promise<string | null | undefined> {
    const result = await database().$client.query(
      "select locked_by from graphile_worker._private_jobs where key = $1",
      [label]
    );
    return z
      .array(z.object({ locked_by: z.string().nullable() }))
      .parse(result.rows)[0]?.locked_by;
  }

  it("releases a job locked just before the lock was taken only once the grace period has passed, and never one locked after", async () => {
    const lockedAt = new Date();
    await lockedJob({
      label: "in-hand",
      workerId: "previous-holder",
      lockedAt: new Date(lockedAt.getTime() - GRACE_MILLISECONDS / 2),
    });
    await lockedJob({
      label: "own",
      workerId: "this-process",
      lockedAt: new Date(lockedAt.getTime() + 100),
    });

    const release = await releaseGoneWorkersJobs({
      database: database(),
      logger,
      tasks: [BGG_JOB.name],
      lockedAt,
      graceMilliseconds: GRACE_MILLISECONDS,
    });
    expect(await lockedBy("in-hand")).toBe("previous-holder");

    await release.done;

    expect(await lockedBy("in-hand")).toBeNull();
    expect(await lockedBy("own")).toBe("this-process");
  });

  it("releases a job locked before the grace period at once", async () => {
    const lockedAt = new Date();
    await lockedJob({
      label: "stuck",
      workerId: "crashed-worker",
      lockedAt: new Date(lockedAt.getTime() - 10 * GRACE_MILLISECONDS),
    });

    const release = await releaseGoneWorkersJobs({
      database: database(),
      logger,
      tasks: [BGG_JOB.name],
      lockedAt,
      graceMilliseconds: GRACE_MILLISECONDS,
    });

    expect(await lockedBy("stuck")).toBeNull();
    release.cancel();
    await release.done;
  });

  it("runs no second pass once cancelled", async () => {
    const lockedAt = new Date();
    await lockedJob({
      label: "in-hand",
      workerId: "previous-holder",
      lockedAt: new Date(lockedAt.getTime() - GRACE_MILLISECONDS / 2),
    });

    const release = await releaseGoneWorkersJobs({
      database: database(),
      logger,
      tasks: [BGG_JOB.name],
      lockedAt,
      graceMilliseconds: GRACE_MILLISECONDS,
    });
    release.cancel();
    await release.done;
    await new Promise((resolve) =>
      setTimeout(resolve, GRACE_MILLISECONDS + 200)
    );

    expect(await lockedBy("in-hand")).toBe("previous-holder");
  });
});
