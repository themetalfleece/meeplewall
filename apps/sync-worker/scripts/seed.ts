// Loads the development library, a varied collection of "seed-user", into DATABASE_URL.
// Idempotent. The image processor's `seed-covers` then draws its covers.
// Usage: pnpm --filter @meeplewall/sync-worker seed
import { closeDatabase, createDatabase } from "@meeplewall/db/database";
import { seedLibrary } from "@meeplewall/db/dev/seed-library";
import { requireVariable } from "./read-variable.ts";

/** "1 expansion" or "2 expansions". */
function countOf({ count, noun }: { count: number; noun: string }): string {
  if (count === 1) {
    return `1 ${noun}`;
  }

  return `${count} ${noun}s`;
}

const database = createDatabase({
  connectionString: requireVariable("DATABASE_URL"),
});
try {
  const summary = await seedLibrary(database);
  console.log(
    `Seeded ${countOf({ count: summary.gameCount, noun: "game" })}, ${countOf({ count: summary.expansionCount, noun: "expansion" })} and the collection of "${summary.username}"`
  );
} finally {
  await closeDatabase(database);
}
