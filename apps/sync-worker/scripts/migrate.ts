// Applies pending migrations to DATABASE_URL, as the worker does at startup.
// Usage: pnpm --filter @meeplewall/sync-worker migrate
import { closeDatabase, createDatabase } from "@meeplewall/db/database";
import { migrateDatabase } from "@meeplewall/db/migrate";
import { requireVariable } from "./read-variable.ts";

const database = createDatabase({
  connectionString: requireVariable("DATABASE_URL"),
});
// The pool needs an error listener, or a dropped idle connection crashes the script and
// graphile-worker warns that it has none; `migrateDatabase` adds the connect one it also wants.
database.$client.on("error", (error) => {
  console.error(`Idle database connection failed: ${error.message}`);
});
try {
  await migrateDatabase(database);
  console.log("Migrations applied");
} finally {
  await closeDatabase(database);
}
