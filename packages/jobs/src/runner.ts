import { DrizzleQueryError } from "drizzle-orm/errors";
import {
  type JobHelpers,
  type LogFunctionFactory,
  Logger,
  type ParsedCronItem,
  parseCronItems,
  type Runner,
  type RunnerOptions,
  run,
  runOnce,
  type TaskList,
} from "graphile-worker";
import { z } from "zod";
import type { JobDefinition } from "./queue.ts";

/** Fixed, so `GRAPHILE_WORKER_SCHEMA` in the environment never moves the queue. */
export const JOB_QUEUE_SCHEMA = "graphile_worker";

/** A `pg.Pool`, typed as graphile-worker takes it, so this package never imports `pg`. */
export type JobQueuePool = NonNullable<RunnerOptions["pgPool"]>;

/**
 * Sends an error on any of the pool's connections to the pool's own `error` listeners, where each
 * worker logs it. graphile-worker warns through `console` when a pool it is handed lacks a
 * `connect` listener, and a connection error with no listener crashes the process.
 */
export function forwardConnectionErrors(pool: JobQueuePool): void {
  if (pool.listenerCount("connect") > 0) {
    return;
  }
  pool.on("connect", (client) => {
    client.on("error", (error) => {
      pool.emit("error", error, client);
    });
  });
}

export type JobLogFields = Record<string, string | number | boolean | null>;

/** Where the runner writes its own lines. The workers' `JsonLogger` fits it as is. */
export interface JobLogger {
  info(message: string, fields?: JobLogFields): void;
  warn(message: string, fields?: JobLogFields): void;
  error(message: string, fields?: JobLogFields): void;
}

/**
 * Sends a job's error, the thrown value whole, to error reporting. The workers pass
 * `@meeplewall/worker-runtime`'s, which fits as is.
 */
export type ReportJobError = (report: {
  message: string;
  error: unknown;
  fields: JobLogFields;
}) => void;

/** What the runner reports a job's final failure as. */
export const JOB_FAILED_MESSAGE = "Job failed on its last attempt";

/** What a handler knows about the attempt it runs in. */
export interface JobContext {
  /** 1 on the first run. */
  attempt: number;
  maxAttempts: number;
  /** True on the final attempt: a throw now leaves the job failed for good. */
  isLastAttempt: boolean;
}

/** A job definition paired with the code that runs it. */
export interface TaskHandler {
  readonly name: string;
  /** The job definition's own limit; an attempt past it was granted by a sweep (`retrySpentJobs`). */
  readonly maxAttempts: number;
  run(payload: unknown, context: JobContext): Promise<void>;
}

/**
 * Pairs a job with its handler. The payload is checked against the job's schema before the
 * handler sees it.
 */
export function defineTask<Payload extends z.ZodType>(
  job: JobDefinition<Payload>,
  handle: (payload: z.output<Payload>, context: JobContext) => Promise<void>
): TaskHandler {
  return {
    name: job.name,
    maxAttempts: job.maxAttempts,
    // Async, so a payload that fails the schema rejects rather than throws.
    run: async (payload, context) =>
      handle(job.payload.parse(payload), context),
  };
}

/** A failed query's cause: its message and Postgres code, or a nested failed query in full. */
function describeQueryCause(cause: Error | undefined): string {
  if (cause === undefined) {
    return "unknown cause";
  }
  if (cause instanceof DrizzleQueryError) {
    return describeJobError(cause);
  }
  const code = Reflect.get(cause, "code");

  return typeof code === "string"
    ? `${cause.message} (code ${code})`
    : cause.message;
}

/**
 * The error a failed attempt leaves in `last_error` and the log. drizzle-orm's message lists a
 * query's bound values, which can hold more than the payload, so only the query's text, with its
 * placeholders, and its cause are kept.
 */
export function describeJobError(error: unknown): string {
  if (error instanceof DrizzleQueryError) {
    return `A database query failed: ${error.query}; cause: ${describeQueryCause(error.cause)}`;
  }
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

/**
 * The tasks as graphile-worker runs them. A handler's error goes to `reportError` whole, with the
 * job's task, id and attempt, on the job's last attempt only: an earlier one is retried. An attempt
 * a sweep granted a spent job (`retrySpentJobs` raises its limit past the definition's) is not
 * reported either: its failure was reported when the job first spent its attempts, and a job that
 * keeps failing would otherwise be reported every day. The error is then rethrown as
 * `describeJobError` describes it, which is what the queue keeps.
 */
function toTaskList({
  tasks,
  reportError,
}: {
  tasks: TaskHandler[];
  reportError: ReportJobError | undefined;
}): TaskList {
  const taskList: TaskList = {};
  for (const task of tasks) {
    taskList[task.name] = async (payload: unknown, helpers: JobHelpers) => {
      const { id, attempts, max_attempts: maxAttempts } = helpers.job;
      const isLastAttempt = attempts >= maxAttempts;
      const isGrantedAttempt = maxAttempts > task.maxAttempts;
      try {
        await task.run(payload, {
          attempt: attempts,
          maxAttempts,
          isLastAttempt,
        });
      } catch (error) {
        if (isLastAttempt && !isGrantedAttempt) {
          reportError?.({
            message: JOB_FAILED_MESSAGE,
            error,
            fields: {
              task: task.name,
              jobId: id,
              attempt: attempts,
              maxAttempts,
            },
          });
        }
        throw new Error(describeJobError(error));
      }
    };
  }

  return taskList;
}

/** The metadata graphile-worker logs a failed attempt with, as much of it as is read. */
const failedAttemptSchema = z.object({
  failure: z.literal(true),
  job: z.object({ attempts: z.number(), max_attempts: z.number() }),
});

/** True for graphile-worker's line of a failed attempt the queue will retry. */
function isRetriedFailure(meta: unknown): boolean {
  const result = failedAttemptSchema.safeParse(meta);

  return (
    result.success && result.data.job.attempts < result.data.job.max_attempts
  );
}

/**
 * graphile-worker's own lines, as the worker's JSON lines. Debug lines are dropped. A failed
 * attempt that will be retried is a `warn`, not the `error` graphile-worker logs it at: only the
 * last failure needs anyone.
 */
function toLogger(logger: JobLogger | undefined): Logger {
  const factory: LogFunctionFactory = (scope) => (level, message, meta) => {
    if (logger === undefined) {
      return;
    }
    const fields: JobLogFields = {
      task: scope.taskIdentifier ?? null,
      jobId: scope.jobId ?? null,
    };
    if (level === "error" && isRetriedFailure(meta)) {
      logger.warn(message, fields);
      return;
    }
    if (level === "error") {
      logger.error(message, fields);
      return;
    }
    if (level === "warning") {
      logger.warn(message, fields);
      return;
    }
    if (level === "info") {
      logger.info(message, fields);
      return;
    }
    if (level === "debug") {
      return;
    }
    const unhandled: never = level;
    throw new Error(`Unhandled log level ${String(unhandled)}`);
  };

  return new Logger(factory);
}

// The write that settles a job is not awaited by graphile-worker; with no batching delay the
// pool's shutdown flushes it, so a stopping worker never leaves a finished job locked for 4 hours.
const SETTLE_AT_ONCE = {
  worker: { completeJobBatchDelay: 0, failJobBatchDelay: 0 },
};

/**
 * A job the runner queues itself on a cron pattern, read in UTC (`17 3 * * *` is 03:17 UTC each
 * day). Its task must be among the runner's own.
 */
export interface JobSchedule {
  /** A schedule queues no payload of its own, so only the job's name and attempts matter. */
  job: Pick<JobDefinition<z.ZodType>, "name" | "maxAttempts">;
  match: string;
}

/**
 * The schedules as graphile-worker's cron items. Each runs under its job's name as both its
 * identifier and its job key, with no backfill, so a worker that was stopped does not come back
 * to a pile of missed runs, and two runs of one schedule never wait at once.
 */
export function toCronItems(schedules: JobSchedule[]): ParsedCronItem[] {
  return parseCronItems(
    schedules.map(({ job, match }) => ({
      task: job.name,
      match,
      identifier: job.name,
      options: {
        backfillPeriod: 0,
        jobKey: job.name,
        maxAttempts: job.maxAttempts,
      },
    }))
  );
}

export interface JobWorkerOptions {
  connectionString: string;
  /** How many jobs run at once. The sync worker runs 1, so BGG sees one request at a time. */
  concurrency: number;
  tasks: TaskHandler[];
  /** Jobs this runner queues itself; each task among `tasks`. */
  schedules?: JobSchedule[];
  logger: JobLogger;
  /** Receives a job's error on its last failed attempt. */
  reportError: ReportJobError;
}

/**
 * Runs the given tasks from the queue until `stop`. Shaped as `RunnableWorker` from
 * `@meeplewall/worker-runtime`, so `runWorkerProcess` owns the signals and the shutdown.
 */
export class JobWorker {
  readonly #options: JobWorkerOptions;
  #runner: Runner | undefined;
  #stopping = false;

  /** @throws Error when a schedule's job has no task among `tasks`. */
  constructor(options: JobWorkerOptions) {
    const taskNames = new Set(options.tasks.map((task) => task.name));
    for (const schedule of options.schedules ?? []) {
      if (!taskNames.has(schedule.job.name)) {
        throw new Error(
          `The schedule of ${schedule.job.name} has no task in this worker`
        );
      }
    }
    this.#options = options;
  }

  get isStopping(): boolean {
    return this.#stopping;
  }

  /** Asks `run` to return once the jobs in hand are finished. */
  stop(): void {
    this.#stopping = true;
    this.#runner?.stop().catch((error: unknown) => {
      this.#options.logger.error("Stopping the job runner failed", {
        error: describeJobError(error),
      });
    });
  }

  /**
   * Runs jobs until `stop` is called. Rejects when the runner stops by itself, as it does when
   * its database goes away, or when a settling write fails and its pool can no longer be trusted.
   */
  async run(): Promise<void> {
    const {
      connectionString,
      concurrency,
      tasks,
      schedules,
      logger,
      reportError,
    } = this.#options;
    const runner = await run({
      connectionString,
      concurrency,
      schema: JOB_QUEUE_SCHEMA,
      taskList: toTaskList({ tasks, reportError }),
      parsedCronItems: toCronItems(schedules ?? []),
      noHandleSignals: true,
      logger: toLogger(logger),
      preset: SETTLE_AT_ONCE,
    });
    this.#runner = runner;
    if (this.#stopping) {
      await runner.stop();
    }

    const fatal = new Promise<never>((_resolve, reject) => {
      runner.events.once("pool:fatalError", ({ error }) => {
        reject(new Error(`The job runner failed: ${describeJobError(error)}`));
      });
    });
    await Promise.race([runner.promise, fatal]);
    if (!this.#stopping) {
      throw new Error("The job runner stopped by itself");
    }
  }
}

/**
 * Runs every job that is due, one at a time, then resolves: for tests. Uses the caller's pool
 * and leaves it open.
 */
export async function runJobsOnce({
  pgPool,
  tasks,
  logger,
  reportError,
}: {
  pgPool: JobQueuePool;
  tasks: TaskHandler[];
  logger?: JobLogger;
  reportError?: ReportJobError;
}): Promise<void> {
  forwardConnectionErrors(pgPool);
  await runOnce({
    pgPool,
    schema: JOB_QUEUE_SCHEMA,
    taskList: toTaskList({ tasks, reportError }),
    noHandleSignals: true,
    logger: toLogger(logger),
    preset: SETTLE_AT_ONCE,
  });
}
