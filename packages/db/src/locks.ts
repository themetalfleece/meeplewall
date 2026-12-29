import { sql } from "drizzle-orm";
import { z } from "zod";
import type { Database, DatabaseExecutor } from "./database.ts";

const acquiredRowSchema = z.object({ acquired_at: z.date() });

/** A session advisory lock held on a connection of its own until released. */
export interface SessionLock {
  /**
   * Rejects if the lock's connection fails, which frees the lock for another process: the holder
   * must stop. Never resolves.
   */
  readonly lost: Promise<never>;
  /** The database's clock when the lock was taken, comparable with timestamps Postgres writes. */
  readonly acquiredAt: Date;
  /** Unlocks and closes the connection. */
  release(): Promise<void>;
}

/**
 * Takes the session advisory lock `key` on a dedicated connection from `database`, waiting while
 * another process holds it. Postgres frees it when the connection ends, so a crashed holder hands
 * it on.
 */
export async function acquireSessionLock(
  database: Database,
  { key }: { key: number }
): Promise<SessionLock> {
  const client = await database.$client.connect();
  let released = false;
  const lost = new Promise<never>((_resolve, reject) => {
    client.on("error", (error) => {
      reject(new Error(`Lost the advisory lock ${key}: ${error.message}`));
    });
    client.on("end", () => {
      if (!released) {
        reject(
          new Error(`Lost the advisory lock ${key}: its connection closed`)
        );
      }
    });
  });
  // A rejection nobody awaits yet must not crash the process.
  lost.catch(() => undefined);
  let acquiredAt: Date;
  try {
    const result = await client.query(
      "select pg_advisory_lock($1), clock_timestamp() as acquired_at",
      [key]
    );
    acquiredAt = acquiredRowSchema.parse(result.rows[0]).acquired_at;
  } catch (error) {
    released = true;
    client.release(true);
    throw error;
  }

  return {
    lost,
    acquiredAt,
    release: async () => {
      released = true;
      try {
        await client.query("select pg_advisory_unlock($1)", [key]);
      } finally {
        client.release(true);
      }
    },
  };
}

/**
 * Takes the transaction advisory lock `key` on `transaction`, waiting while another transaction
 * holds it. Postgres frees it when the transaction commits or rolls back, so call it only inside
 * one: on a plain pool connection the lock would end with that statement's implicit transaction.
 */
export async function lockForTransaction(
  transaction: DatabaseExecutor,
  { key }: { key: number }
): Promise<void> {
  await transaction.execute(sql`select pg_advisory_xact_lock(${key})`);
}
