import { BggHttpError } from "@meeplewall/boardgamegeek/http";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import {
  type ReceivedEnvelope,
  type SentryIngestStub,
  startSentryIngestStub,
} from "@meeplewall/error-report/testing/ingest-stub";
import { defineJob, enqueueJob } from "@meeplewall/jobs/queue";
import {
  defineTask,
  JOB_FAILED_MESSAGE,
  runJobsOnce,
  type TaskHandler,
} from "@meeplewall/jobs/runner";
import {
  REPORT_FLUSH_MILLISECONDS,
  startErrorReporting,
} from "@meeplewall/worker-runtime/error-reporting";
import { JsonLogger, LOG_LEVELS } from "@meeplewall/worker-runtime/logger";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

// A job's failure as the sync worker reports it: the real queue on the compose Postgres runs a task
// that throws the real error classes, and the real SDK sends to a stand-in for Sentry's ingest on
// this machine. The SDK keeps one client per process, so each test starts its own reporter and
// closes it, which also waits for what it sent.

const serverUrl = await resolveTestServerUrl();

/** A BGG username only the failing jobs know, which no report may carry. */
const USERNAME = "SecretSyncUser";

const COLLECTION_PROBE_JOB = defineJob({
  name: "collection-probe",
  payload: z.object({ username: z.string() }),
  maxAttempts: 2,
});

const eventSchema = z.looseObject({
  exception: z.object({
    values: z.array(z.looseObject({ type: z.string(), value: z.string() })),
  }),
  extra: z.record(z.string(), z.unknown()),
});

const logLineSchema = z.looseObject({
  level: z.enum(LOG_LEVELS),
  message: z.string(),
});

function eventOf(envelope: ReceivedEnvelope | undefined) {
  return eventSchema.parse(envelope?.lines[2]);
}

describe.skipIf(serverUrl === undefined)("a failed job's error report", () => {
  const database = useTestDatabase(serverUrl);
  let ingest: SentryIngestStub;

  beforeAll(async () => {
    ingest = await startSentryIngestStub({ port: 0 });
  });

  afterAll(async () => {
    await ingest.close();
  });

  /**
   * Queues the probe job, then runs it on each of its two attempts with a reporter on the stub,
   * and returns what the stub received and what the runner logged at warn and error.
   */
  async function runBothAttempts(task: TaskHandler) {
    const before = ingest.envelopes().length;
    const lines: string[] = [];
    const logger = new JsonLogger({
      write: (line) => lines.push(line),
      level: "warn",
    });
    await enqueueJob(database(), {
      job: COLLECTION_PROBE_JOB,
      payload: { username: USERNAME },
      jobKey: "collection-probe",
      priority: 0,
      jobKeyMode: "replace",
    });
    const reporter = await startErrorReporting({
      dsn: ingest.dsn,
      release: "abc123",
      environment: "local",
    });

    await runJobsOnce({
      pgPool: database().$client,
      tasks: [task],
      logger,
      reportError: reporter.report,
    });
    await database().execute(
      sql`select graphile_worker.reschedule_jobs(array(select id from graphile_worker.jobs), run_at := now())`
    );
    await runJobsOnce({
      pgPool: database().$client,
      tasks: [task],
      logger,
      reportError: reporter.report,
    });
    await reporter.close(REPORT_FLUSH_MILLISECONDS);

    return {
      envelopes: ingest.envelopes().slice(before),
      failureLevels: lines
        .map((line) => logLineSchema.parse(JSON.parse(line)))
        .filter((entry) => entry.message.startsWith("Failed task"))
        .map((entry) => entry.level),
    };
  }

  it("sends nothing for the first attempt and one report for the last, its BGG URL's username masked", async () => {
    const { envelopes, failureLevels } = await runBothAttempts(
      defineTask(COLLECTION_PROBE_JOB, async ({ username }) => {
        throw new BggHttpError({
          status: 500,
          url: `https://boardgamegeek.com/xmlapi2/collection?username=${username}&stats=1&excludesubtype=boardgameexpansion`,
        });
      })
    );

    expect(envelopes).toHaveLength(1);
    expect(envelopes[0]?.text).not.toContain(USERNAME);
    const event = eventOf(envelopes[0]);
    expect(event.exception.values).toEqual([
      expect.objectContaining({
        type: "BggHttpError",
        value:
          "BGG answered 500 for https://boardgamegeek.com/xmlapi2/collection?username=[Filtered]&stats=1&excludesubtype=boardgameexpansion",
      }),
    ]);
    expect(event.extra).toEqual({
      task: "collection-probe",
      jobId: expect.any(String),
      attempt: 2,
      maxAttempts: 2,
      logMessage: JOB_FAILED_MESSAGE,
    });
    // The retried attempt is a warning, the last an error.
    expect(failureLevels).toEqual(["warn", "error"]);
  });

  it("sends a failed query's error without its bound values, its cause kept", async () => {
    const { envelopes } = await runBothAttempts(
      defineTask(COLLECTION_PROBE_JOB, async ({ username }) => {
        await database().execute(
          sql`select name from missing_collection_table where name = ${username}`
        );
      })
    );

    expect(envelopes).toHaveLength(1);
    expect(envelopes[0]?.text).not.toContain(USERNAME);
    const values = eventOf(envelopes[0]).exception.values;
    expect(values).toEqual([
      expect.objectContaining({
        value: expect.stringContaining(
          'relation "missing_collection_table" does not exist'
        ),
      }),
      // drizzle-orm's DrizzleQueryError keeps the name Error.
      expect.objectContaining({
        type: "Error",
        value:
          "Failed query: select name from missing_collection_table where name = $1\nparams: [Filtered]",
      }),
    ]);
  });
});
