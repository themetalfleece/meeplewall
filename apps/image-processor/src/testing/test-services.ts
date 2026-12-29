import type { Database } from "@meeplewall/db/database";
import {
  COMPOSE_DATABASE_URL,
  canReachPostgres,
  TestDatabase,
} from "@meeplewall/db/testing";
import { createStorage, type Storage } from "@meeplewall/storage/storage";
import { COMPOSE_STORAGE_OPTIONS } from "@meeplewall/storage/testing/compose";
import { isContinuousIntegration, type ServiceConfig } from "../env.ts";

/** The compose Postgres and minio, the same locally and in CI. */
const COMPOSE_SERVICES: ServiceConfig = {
  databaseUrl: COMPOSE_DATABASE_URL,
  storage: COMPOSE_STORAGE_OPTIONS,
};

async function canReachStorage(endpoint: string): Promise<boolean> {
  try {
    const response = await fetch(new URL("/minio/health/live", endpoint), {
      signal: AbortSignal.timeout(2_000),
    });
    return response.ok;
  } catch {
    return false;
  }
}

/**
 * The compose Postgres and minio, or undefined when either is down so the
 * suite skips. Under CI a missing service throws instead.
 */
export async function resolveTestServices(): Promise<
  ServiceConfig | undefined
> {
  const reachable =
    (await canReachPostgres(COMPOSE_SERVICES.databaseUrl)) &&
    (await canReachStorage(COMPOSE_SERVICES.storage.endpoint));
  if (reachable) {
    return COMPOSE_SERVICES;
  }
  if (isContinuousIntegration()) {
    throw new Error(
      "CI must run the worker suite, but the compose Postgres or minio is unreachable"
    );
  }

  return undefined;
}

/**
 * A freshly migrated database of its own, so the worker never takes jobs that
 * belong to another suite or to local data, plus a client for the bucket.
 */
export class TestServices {
  readonly storage: Storage;
  readonly #testDatabase: TestDatabase;

  private constructor({
    testDatabase,
    storage,
  }: { testDatabase: TestDatabase; storage: Storage }) {
    this.#testDatabase = testDatabase;
    this.storage = storage;
  }

  static async create(config: ServiceConfig): Promise<TestServices> {
    const testDatabase = await TestDatabase.create({
      serverUrl: config.databaseUrl,
    });

    return new TestServices({
      testDatabase,
      storage: createStorage(config.storage),
    });
  }

  get database(): Database {
    return this.#testDatabase.database;
  }

  /** Empties every table. */
  async reset(): Promise<void> {
    await this.#testDatabase.reset();
  }

  async destroy(): Promise<void> {
    await this.#testDatabase.destroy();
  }
}
