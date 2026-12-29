import { type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import type { DatabaseExecutor } from "../database.ts";
import { ipGameRequests } from "../schema/ip-game-requests.ts";

/**
 * Records that the IP behind `ipHash` queued a fetch of `bggId`. Every enqueue is a row of its
 * own, the same game from the same IP again included, so each one counts.
 */
export async function recordIpGameRequest(
  database: DatabaseExecutor,
  { ipHash, bggId }: { ipHash: string; bggId: number }
): Promise<void> {
  await database.insert(ipGameRequests).values({ ipHash, bggId });
}

/** The rows written within a window. */
export interface WindowedCount {
  count: number;
  /**
   * Whole seconds until the oldest of them leaves the window, at least 1, on the database clock
   * that wrote them; null when there are none.
   */
  secondsUntilOldestLeaves: number | null;
}

/** What the game fetch rows say, site-wide and for one IP. */
export interface IpGameRequestSummary {
  /** Games whose fetch, queued from a row, is still waiting, running or due a retry. */
  waiting: number;
  /** The same, for the rows of the one IP. */
  waitingFromIp: number;
  /** Every row within the window. */
  recent: WindowedCount;
  /** The one IP's rows within the window. */
  recentFromIp: WindowedCount;
}

/**
 * The kind of queue job a row queued: its task, and the payload field that lists the ids it
 * fetches. A row's own job lists its game alone.
 */
export interface GameFetchJob {
  task: string;
  idsField: string;
}

/**
 * The live jobs of `job` that fetch one game, `(bgg_id, created_at)`: waiting, running or due a
 * retry. Read from the queue's own tables by the payload, not the key, since an enqueue under a
 * running job's key clears that key while the job runs on: a collection's single-game batch can
 * take over the key of a game page's running fetch.
 */
function liveSingleFetches(job: GameFetchJob): SQL {
  const ids = sql`(queued_job.payload::jsonb -> ${job.idsField}::text)`;
  return sql`
    select (${ids} ->> 0)::int as bgg_id, queued_job.created_at
    from graphile_worker._private_jobs as queued_job
    join graphile_worker._private_tasks as job_task on job_task.id = queued_job.task_id
    where job_task.identifier = ${job.task}
      and (queued_job.attempts < queued_job.max_attempts or queued_job.locked_at is not null)
      and jsonb_array_length(case when jsonb_typeof(${ids}) = 'array' then ${ids} else '[]'::jsonb end) = 1
  `;
}

/**
 * True for a row of `ip_game_requests` (aliased `request`) whose own fetch is still live: a
 * single-game job for its game created no later than the row. A job for the same game a
 * collection sync queued after the row's fetch finished is not the row's.
 */
const rowIsWaiting = sql`exists (
  select 1 from live_fetches
  where live_fetches.bgg_id = request.bgg_id
    and live_fetches.created_at <= request.requested_at
)`;

const summarySchema = z.object({
  waiting: z.number().int(),
  waiting_from_ip: z.number().int(),
  recent: z.number().int(),
  recent_seconds_left: z.number().int().nullable(),
  recent_from_ip: z.number().int(),
  recent_from_ip_seconds_left: z.number().int().nullable(),
});

/** Whole seconds until the oldest row matching `filter` leaves the window, or null for none. */
function secondsUntilOldestLeaves({
  filter,
  windowSeconds,
}: {
  filter: SQL;
  windowSeconds: number;
}): SQL {
  // A case, since greatest() would turn the null of no rows into 1.
  return sql`case
    when min(requested_at) filter (where ${filter}) is null then null
    else greatest(1, ceil(extract(epoch from (min(requested_at) filter (where ${filter}) + make_interval(secs => ${windowSeconds}) - now()))))::int
  end`;
}

/**
 * Counts the game fetch rows for the caps, in one query, on the database's clock: the games whose
 * own job (`job`, holding the row's game alone and created no later than the row) is still
 * waiting, running or due a retry, site-wide and for `ipHash`, and the rows written within the
 * last `windowSeconds`, site-wide and for `ipHash`, each with how long until its oldest leaves the
 * window. A job for the same game that a collection sync queued after a finished fetch is not
 * counted, and a running fetch whose key a later batch took over still is.
 */
export async function summarizeIpGameRequests(
  database: DatabaseExecutor,
  {
    ipHash,
    windowSeconds,
    job,
  }: { ipHash: string; windowSeconds: number; job: GameFetchJob }
): Promise<IpGameRequestSummary> {
  const recent = sql`requested_at > now() - make_interval(secs => ${windowSeconds})`;
  const recentFromIp = sql`ip_hash = ${ipHash} and ${recent}`;
  const result = await database.execute(sql`
    with live_fetches as materialized (${liveSingleFetches(job)}),
    counted as (
      select request.ip_hash, request.bgg_id, request.requested_at, ${rowIsWaiting} as waiting
      from ${ipGameRequests} as request
    )
    select
      count(distinct bgg_id) filter (where waiting)::int as waiting,
      count(distinct bgg_id) filter (where waiting and ip_hash = ${ipHash})::int as waiting_from_ip,
      count(*) filter (where ${recent})::int as recent,
      ${secondsUntilOldestLeaves({ filter: recent, windowSeconds })} as recent_seconds_left,
      count(*) filter (where ${recentFromIp})::int as recent_from_ip,
      ${secondsUntilOldestLeaves({ filter: recentFromIp, windowSeconds })} as recent_from_ip_seconds_left
    from counted
  `);
  const [row] = z.array(summarySchema).parse(result.rows);
  if (row === undefined) {
    throw new Error("The game fetch summary returned no row");
  }

  return {
    waiting: row.waiting,
    waitingFromIp: row.waiting_from_ip,
    recent: {
      count: row.recent,
      secondsUntilOldestLeaves: row.recent_seconds_left,
    },
    recentFromIp: {
      count: row.recent_from_ip,
      secondsUntilOldestLeaves: row.recent_from_ip_seconds_left,
    },
  };
}

/**
 * Deletes every row older than `maxAgeSeconds` whose own fetch is no longer live (as
 * `summarizeIpGameRequests` reads it), so a fetch still waiting after the hour keeps counting
 * against the waiting caps. Returns how many went.
 */
export async function deleteExpiredIpGameRequests(
  database: DatabaseExecutor,
  { maxAgeSeconds, job }: { maxAgeSeconds: number; job: GameFetchJob }
): Promise<number> {
  const result = await database.execute(sql`
    with live_fetches as materialized (${liveSingleFetches(job)})
    delete from ${ipGameRequests} as request
    where request.requested_at <= now() - make_interval(secs => ${maxAgeSeconds})
      and not ${rowIsWaiting}
    returning request.bgg_id
  `);

  return result.rows.length;
}
