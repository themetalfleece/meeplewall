# packages/jobs

`@meeplewall/jobs`: the job queue, over graphile-worker in our own Postgres. The only workspace that imports `graphile-worker` (`lint/plugins/vendor-graphile.grit`). Read `.agents/skills/vendor-graphile-worker/` before changing anything here.

- `./queue`: `JOB_PRIORITY`, `defineJob` (a name, a Zod payload, `maxAttempts` of at least 2), `enqueueJob` on the caller's Drizzle database or transaction through `graphile_worker.add_job`, `listQueuedJobs`, the live jobs of one task by key or by a value the key lists, `isJobRunningFor`, which finds a running one by its payload, `raiseJobPriority`, which moves waiting jobs up and keeps their payload, and `releaseJobsOfGoneWorkers`, for the one process that runs those tasks, `pruneSpentJobs` and `retrySpentJobs`.
- `./runner`: `defineTask`, which parses the payload before the handler sees it, `JobWorker` for the workers, with optional cron `schedules` (`toCronItems`) and a `reportError` (`ReportJobError`) that gets a job's error whole on its last failed attempt, not on one the cover sweep granted (shaped as `RunnableWorker` from `@meeplewall/worker-runtime`, whose reporter it takes), `runJobsOnce` for tests, `describeJobError`, `JOB_FAILED_MESSAGE`, and `forwardConnectionErrors`. A failed attempt the queue will retry is logged at `warn`, the last at `error`.
- `./migrate`: `migrateJobQueue`, called only by `migrateDatabase` in `@meeplewall/db/migrate`, under its advisory lock.
- `./image-job`: the image job and the cover sweep (`COVER_SWEEP_JOB`, `runCoverSweep`), defined here so `packages/collection-sync` enqueues it and `apps/image-processor` runs it without depending on each other.

## Rules

- **No workspace dependency.** `@meeplewall/db` depends on this package for its migrator, so the queue takes any executor with `execute(sql)` (`SqlExecutor`) rather than importing the database's types.
- **Payloads hold ids and usernames only.** They stay in Postgres until the job succeeds or is pruned.
- **A job's error never carries a query's bound values.** `describeJobError` keeps only a failed query's cause. The error handed to `reportError` is the thrown one, whole: the scrubber of `@meeplewall/error-report` masks the values before it leaves.

## Tests

The unit tests here need no database. The queue's behaviour against Postgres (transactions, keys, priorities, retries) is tested in `packages/db/src/job-queue.test.ts`, which can use both packages.
