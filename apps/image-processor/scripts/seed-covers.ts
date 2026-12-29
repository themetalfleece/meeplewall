// Draws original covers for the seeded games and stores them in the local bucket, as the image
// processor stores real ones. Idempotent. Run the sync worker's `seed` first.
// Usage: pnpm --filter @meeplewall/image-processor seed-covers
import { closeDatabase, createDatabase } from "@meeplewall/db/database";
import { listSeedCovers } from "@meeplewall/db/dev/seed-library";
import { createStorage } from "@meeplewall/storage/storage";
import { createRevalidate } from "@meeplewall/worker-runtime/revalidate";
import { loadWorkerConfig } from "../src/env.ts";
import { storeSeedCovers } from "./store-seed-covers.ts";

const config = loadWorkerConfig();
const revalidate = createRevalidate({
  webInternalUrl: config.webInternalUrl,
  secret: config.revalidateSecret,
});

/** Has a running site show the new covers. One that is not running reads them when it starts. */
async function refreshSite(gameIds: readonly number[]): Promise<void> {
  try {
    for (const bggGameId of gameIds) {
      await revalidate({ bggGameId });
    }
  } catch (error) {
    console.warn("The site was not told of the new covers", error);
  }
}

const database = createDatabase({ connectionString: config.databaseUrl });
try {
  const gameIds = await storeSeedCovers({
    database,
    storage: createStorage(config.storage),
    covers: listSeedCovers(),
  });
  console.log(`Drew ${gameIds.length} covers`);
  await refreshSite(gameIds);
} finally {
  await closeDatabase(database);
}
