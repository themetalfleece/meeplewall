/** Finds the database's tables in the newest snapshot of the schema, which drizzle-kit writes. */
import type { Source } from "yagram";
import { z } from "zod";

const SNAPSHOT = /^packages\/db\/src\/migrations\/meta\/\d+_snapshot\.json$/;

const snapshotSchema = z.object({
  tables: z.record(
    z.string(),
    z.object({
      name: z.string(),
      columns: z.record(
        z.string(),
        z.object({ name: z.string(), type: z.string() })
      ),
      foreignKeys: z.record(z.string(), z.object({ tableTo: z.string() })),
    })
  ),
});

export const TABLES: Source = {
  find({ files, read }) {
    const newest = files
      .filter((file) => SNAPSHOT.test(file))
      .toSorted()
      .at(-1);
    if (newest === undefined) {
      throw new Error("packages/db has no snapshot of its schema.");
    }
    const { tables } = snapshotSchema.parse(JSON.parse(read(newest)));
    return Object.values(tables).map(({ name, columns, foreignKeys }) => ({
      name,
      rows: Object.values(columns).map(
        (column) => `${column.name}: ${column.type}`
      ),
      uses: [
        ...new Set(Object.values(foreignKeys).map(({ tableTo }) => tableTo)),
      ],
    }));
  },
};
