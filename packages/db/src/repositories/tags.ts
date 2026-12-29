import { asc, eq, min, sql } from "drizzle-orm";
import type { DatabaseExecutor } from "../database.ts";
import { type BggTag, bggGameTags, bggTags } from "../schema/bgg-tags.ts";

/**
 * Every tag with the id it goes by. BGG files a few names, such as "Memory", under both its
 * categories and its mechanics, "Real-time" with a capital in one; a reader sees one tag, so each
 * name goes by its lowest id and that one's spelling.
 */
export function mergedTags(database: DatabaseExecutor) {
  return database
    .select({
      id: bggTags.id,
      name: sql<string>`first_value(${bggTags.name}) over (partition by lower(${bggTags.name}) order by ${bggTags.id})`.as(
        "merged_name"
      ),
      mergedId:
        sql<number>`min(${bggTags.id}) over (partition by lower(${bggTags.name}))`.as(
          "merged_id"
        ),
    })
    .from(bggTags)
    .as("merged_tags");
}

/**
 * A stored game's tags, its categories before its mechanics, each name once. Empty for a game
 * that has none or is not stored.
 */
export async function listGameTags(
  database: DatabaseExecutor,
  { gameId }: { gameId: number }
): Promise<BggTag[]> {
  const tags = mergedTags(database);

  return database
    .select({ id: tags.mergedId, name: tags.name })
    .from(bggGameTags)
    .innerJoin(tags, eq(tags.id, bggGameTags.tagId))
    .where(eq(bggGameTags.gameId, gameId))
    .groupBy(tags.mergedId, tags.name)
    .orderBy(asc(min(bggGameTags.position)));
}

/** Keeps the first of each tag BGG lists twice for one game. */
function uniqueTags(tags: BggTag[]): BggTag[] {
  const seen = new Set<number>();

  return tags.filter((tag) => {
    if (seen.has(tag.id)) {
      return false;
    }
    seen.add(tag.id);
    return true;
  });
}

/**
 * Replaces a stored game's tags, storing any tag not seen before and any name BGG
 * changed. Call it in the transaction that holds the game's row. The tags are written in id
 * order, so two games stored at once wait for each other and never deadlock.
 */
export async function replaceGameTags(
  transaction: DatabaseExecutor,
  { gameId, tags }: { gameId: number; tags: BggTag[] }
): Promise<void> {
  await transaction.delete(bggGameTags).where(eq(bggGameTags.gameId, gameId));
  const listed = uniqueTags(tags);
  if (listed.length === 0) {
    return;
  }

  await transaction
    .insert(bggTags)
    .values(listed.toSorted((first, second) => first.id - second.id))
    .onConflictDoUpdate({
      target: bggTags.id,
      set: { name: sql`excluded.name` },
      setWhere: sql`${bggTags.name} is distinct from excluded.name`,
    });
  await transaction.insert(bggGameTags).values(
    listed.map((tag, position) => ({
      gameId,
      tagId: tag.id,
      position,
    }))
  );
}
