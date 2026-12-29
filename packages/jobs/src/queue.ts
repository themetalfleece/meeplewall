import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";

/**
 * Queue order, lower first (graphile-worker runs ascending priority, then by run time). A sync's
 * `thing` batches take their sync's priority; image jobs run in their own worker.
 */
export const JOB_PRIORITY = {
  /** A refresh a visitor pressed. */
  refresh: -10,
  /** A collection never synced before. */
  newCollection: 0,
  /** A game page for a game never stored before. */
  newGamePage: 5,
  /** A refetch of stale data, a visit-started resync of a day-old collection included. */
  staleRefetch: 10,
  /** The background refetch of games stored before a new field, behind everything a visitor waits on. */
  outdatedRefetch: 15,
  /** A new or changed cover. */
  image: 20,
  /** An older cover stored without one of its sizes, behind every new cover. */
  imageBackfill: 30,
} as const;

/** One kind of job: the task name the runner dispatches on, its payload schema and its retries. */
export interface JobDefinition<Payload extends z.ZodType> {
  readonly name: string;
  readonly payload: Payload;
  /** Every attempt, the first included. At least 2, so a job lost mid-run is retried. */
  readonly maxAttempts: number;
}

/** Declares a job. Payloads hold ids and usernames only: they stay in Postgres until pruned. */
export function defineJob<Payload extends z.ZodType>(
  definition: JobDefinition<Payload>
): JobDefinition<Payload> {
  if (!Number.isInteger(definition.maxAttempts) || definition.maxAttempts < 2) {
    throw new RangeError(
      `Job ${definition.name} needs at least 2 attempts, so a job lost mid-run is retried`
    );
  }

  return definition;
}

/**
 * A Drizzle database or open transaction. Structural, so this package stays free of
 * `@meeplewall/db`, which depends on it.
 */
export interface SqlExecutor {
  execute(query: SQL): PromiseLike<{ rows: Record<string, unknown>[] }>;
}

/** How a second enqueue under a waiting job's key treats that job's run time. */
export type JobKeyMode = "replace" | "preserve_run_at";

export interface EnqueueOptions<Payload extends z.ZodType> {
  job: JobDefinition<Payload>;
  payload: z.input<Payload>;
  /** Merges repeats: a waiting job under the same key is updated instead of duplicated. */
  jobKey: string;
  priority: number;
  /** Defaults to now. */
  runAt?: Date | undefined;
  jobKeyMode: JobKeyMode;
}

/**
 * Queues a job on the caller's executor through `graphile_worker.add_job`, so a rollback leaves
 * nothing queued and the worker's wake-up is sent at commit. An enqueue under the key of a waiting
 * job replaces its payload, priority and attempts; under the key of a running job it inserts a
 * new job, and the running one loses its key.
 */
export async function enqueueJob<Payload extends z.ZodType>(
  executor: SqlExecutor,
  { job, payload, jobKey, priority, runAt, jobKeyMode }: EnqueueOptions<Payload>
): Promise<void> {
  const parsed = job.payload.parse(payload);
  await executor.execute(sql`
    select graphile_worker.add_job(
      identifier => ${job.name}::text,
      payload => ${JSON.stringify(parsed)}::json,
      run_at => ${runAt === undefined ? null : runAt.toISOString()}::timestamptz,
      max_attempts => ${job.maxAttempts}::int,
      job_key => ${jobKey}::text,
      priority => ${priority}::int,
      job_key_mode => ${jobKeyMode}::text
    )
  `);
}

const queuedJobSchema = z.object({
  key: z.string(),
  priority: z.number().int(),
  attempts: z.number().int(),
  max_attempts: z.number().int(),
  running: z.boolean(),
});

/** A keyed job that is waiting, running or due a retry: not one that used every attempt. */
export interface QueuedJob {
  key: string;
  priority: number;
  /** True while a worker holds it. */
  running: boolean;
}

/** Keys that are `prefix` followed by a comma-separated list holding `value`. */
export interface KeyListing {
  prefix: string;
  value: string;
}

/** The filter of `listQueuedJobs`' optional `keys` and `keyListing`. */
function keyFilterOf({
  keys,
  keyListing,
}: {
  keys: string[] | undefined;
  keyListing: KeyListing | undefined;
}): SQL {
  const among = keys === undefined ? sql`true` : sql`key in (${listOf(keys)})`;
  if (keyListing === undefined) {
    return among;
  }

  return sql`${among} and starts_with(key, ${keyListing.prefix})
    and ${keyListing.value} = any(string_to_array(substr(key, char_length(${keyListing.prefix}) + 1), ','))`;
}

/**
 * The keyed jobs of `task` still to run, waiting, running or due a retry, optionally only those
 * among `keys`, and only those whose key lists a value (`keyListing`, such as a `thing` batch
 * holding one game). A job that used every attempt (the dead letter) is left out, and so is one
 * with no key. Reads the public `jobs` view, which has no payload, so a job is known by its key.
 */
export async function listQueuedJobs(
  executor: SqlExecutor,
  {
    task,
    keys,
    keyListing,
  }: { task: string; keys?: string[]; keyListing?: KeyListing }
): Promise<QueuedJob[]> {
  if (keys !== undefined && keys.length === 0) {
    return [];
  }
  const keyFilter = keyFilterOf({ keys, keyListing });
  const result = await executor.execute(sql`
    select key, priority, attempts, max_attempts, locked_at is not null as running
    from graphile_worker.jobs
    where task_identifier = ${task}
      and key is not null
      and (attempts < max_attempts or locked_at is not null)
      and ${keyFilter}
  `);

  return z
    .array(queuedJobSchema)
    .parse(result.rows)
    .map((row) => ({
      key: row.key,
      priority: row.priority,
      running: row.running,
    }));
}

const runningSchema = z.array(z.object({ running: z.boolean() }));

/**
 * Whether a worker holds a job of `task` whose payload lists `value` under `idsField`. Read from
 * the queue's own tables by the payload, not the key, since an enqueue under a running job's key
 * clears that key while the job runs on, which hides it from `listQueuedJobs`.
 */
export async function isJobRunningFor(
  executor: SqlExecutor,
  { task, idsField, value }: { task: string; idsField: string; value: number }
): Promise<boolean> {
  const result = await executor.execute(sql`
    select exists (
      select 1
      from graphile_worker._private_jobs as jobs
      join graphile_worker._private_tasks as tasks on tasks.id = jobs.task_id
      where tasks.identifier = ${task}
        and jobs.locked_at is not null
        and jobs.payload::jsonb -> ${idsField}::text @> to_jsonb(${value}::int)
    ) as running
  `);

  return runningSchema.parse(result.rows).some((row) => row.running);
}

function listOf(values: string[]): SQL {
  return sql.join(
    values.map((value) => sql`${value}`),
    sql`, `
  );
}

/**
 * Moves the waiting jobs of `task` under `keys` up to `priority`, leaving their payload and run
 * time as they are. Jobs already at that priority or ahead, and jobs a worker holds, are left alone.
 * Unlike a second enqueue under the key, this keeps whatever the waiting job's payload carries.
 */
export async function raiseJobPriority(
  executor: SqlExecutor,
  { task, keys, priority }: { task: string; keys: string[]; priority: number }
): Promise<void> {
  if (keys.length === 0) {
    return;
  }
  await executor.execute(sql`
    select graphile_worker.reschedule_jobs(
      array(
        select id from graphile_worker.jobs
        where task_identifier = ${task}
          and key in (${listOf(keys)})
          and locked_at is null
          and priority > ${priority}
      ),
      priority := ${priority}::int
    )
  `);
}

const workerIdsSchema = z.array(z.object({ locked_by: z.string() }));

/**
 * Releases the jobs of `tasks` that a worker left locked, so they run again now instead of after
 * graphile-worker's 4-hour stale-lock wait. Call it only from the one process that runs `tasks`,
 * before its runner starts and while it holds a lock no other such process can hold: every job of
 * those tasks still locked then belongs to a worker that is gone. A worker's other jobs are
 * released too, so `tasks` must be every task that worker ran. A released job that has used every
 * attempt stays dead. Only a worker whose every lock among them was taken before `lockedBefore` is
 * released: one that locked a job since may be the previous holder finishing its job in hand after
 * losing the lock, or this process's own runner.
 *
 * @returns The ids of the workers whose jobs were released.
 */
export async function releaseJobsOfGoneWorkers(
  executor: SqlExecutor,
  { tasks, lockedBefore }: { tasks: string[]; lockedBefore: Date }
): Promise<string[]> {
  if (tasks.length === 0) {
    return [];
  }
  const result = await executor.execute(sql`
    select locked_by from graphile_worker.jobs
    where task_identifier in (${listOf(tasks)}) and locked_by is not null
    group by locked_by
    having max(locked_at) < ${lockedBefore.toISOString()}::timestamptz
  `);
  const workerIds = workerIdsSchema
    .parse(result.rows)
    .map((row) => row.locked_by);
  if (workerIds.length === 0) {
    return [];
  }
  await executor.execute(sql`
    select graphile_worker.force_unlock_workers(array[${listOf(workerIds)}]::text[])
  `);

  return workerIds;
}

const affectedSchema = z.array(
  z.object({ id: z.union([z.string(), z.number()]) })
);

/** A job that used every attempt is kept this long for the operator, then pruned. */
export const SPENT_JOB_RETENTION_SECONDS = 7 * 24 * 60 * 60;

/**
 * Deletes the jobs of `tasks` that used every attempt (the dead letter) and were last touched over
 * `olderThanSeconds` ago, through `graphile_worker.complete_jobs`. A job a worker holds is left.
 * Call it for the tasks of the process that runs them, so another process's dead jobs, such as the
 * covers the image processor's sweep retries, stay. An enqueue under a spent job's key never
 * revives it: graphile-worker clears that key and queues a new job, which this leaves. One
 * statement still picks, locks (skipping a row another transaction holds) and deletes, so no change
 * lands between the check and the delete; the public view cannot be locked, so it reads the
 * queue's own tables.
 *
 * @returns How many jobs went.
 */
export async function pruneSpentJobs(
  executor: SqlExecutor,
  { tasks, olderThanSeconds }: { tasks: string[]; olderThanSeconds: number }
): Promise<number> {
  if (tasks.length === 0) {
    return 0;
  }
  const result = await executor.execute(sql`
    select id from graphile_worker.complete_jobs(
      array(
        select jobs.id
        from graphile_worker._private_jobs as jobs
        join graphile_worker._private_tasks as tasks on tasks.id = jobs.task_id
        where tasks.identifier in (${listOf(tasks)})
          and jobs.attempts >= jobs.max_attempts
          and jobs.locked_at is null
          and jobs.updated_at < now() - make_interval(secs => ${olderThanSeconds})
        for update of jobs skip locked
      )
    )
  `);

  return affectedSchema.parse(result.rows).length;
}

/**
 * Gives every job of `task` that used every attempt one attempt more, due now: its limit is raised
 * by one, so a failure leaves it spent again, for the next call, and the runner can tell the
 * attempt from the job's own (its limit is past the definition's, `TaskHandler.maxAttempts`), which
 * it does not report. A job a worker
 * holds is left. This is how a daily sweep retries after the queue's own retries are spent. A
 * spent job with no key was superseded (an enqueue under its key cleared it and queued a new job),
 * so it is deleted instead, never run twice. The retry picks and locks its rows in the statement
 * that reschedules them, skipping a row another transaction holds, so an enqueue superseding a job
 * mid-sweep never gets that job rescheduled.
 *
 * @returns How many jobs were given an attempt.
 */
export async function retrySpentJobs(
  executor: SqlExecutor,
  { task }: { task: string }
): Promise<number> {
  await executor.execute(sql`
    select id from graphile_worker.complete_jobs(
      array(
        select id from graphile_worker.jobs
        where task_identifier = ${task}
          and key is null
          and attempts >= max_attempts
          and locked_at is null
      )
    )
  `);
  const result = await executor.execute(sql`
    with spent as (
      select jobs.id, jobs.max_attempts
      from graphile_worker._private_jobs as jobs
      join graphile_worker._private_tasks as tasks on tasks.id = jobs.task_id
      where tasks.identifier = ${task}
        and jobs.key is not null
        and jobs.attempts >= jobs.max_attempts
        and jobs.locked_at is null
      for update of jobs skip locked
    )
    select retried.id
    from spent,
      lateral graphile_worker.reschedule_jobs(
        array[spent.id],
        run_at := now(),
        max_attempts := spent.max_attempts + 1
      ) as retried
  `);

  return affectedSchema.parse(result.rows).length;
}
