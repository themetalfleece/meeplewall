import { z } from "zod";
import curatedCollectionsFile from "#curated-collections";
import { parseUsername } from "@/lib/navigation/route-params";

const curatedCollectionSchema = z.strictObject({
  /** As BGG spells it; the home page links to it as the collection route reads it back. */
  username: z
    .string()
    .refine(
      (username) => parseUsername(encodeURIComponent(username)) === username,
      { message: "Not a BGG username as the collection page reads one" }
    ),
  blurb: z.string().trim().min(1),
});

const curatedCollectionsSchema = z
  .array(curatedCollectionSchema)
  .superRefine((entries, context) => {
    const seen = new Set<string>();
    for (const [index, entry] of entries.entries()) {
      const key = entry.username.toLowerCase();
      if (seen.has(key)) {
        context.addIssue({
          code: "custom",
          path: [index, "username"],
          message: `${entry.username} is listed twice`,
        });
      }
      seen.add(key);
    }
  });

/** One collection the operator lists on the home page. */
export type CuratedCollection = z.infer<typeof curatedCollectionSchema>;

/**
 * The curated collections in `value`, in the listed order. Throws on a malformed entry, a
 * username the collection page would refuse, or a username listed twice.
 */
export function parseCuratedCollections(value: unknown): CuratedCollection[] {
  const result = curatedCollectionsSchema.safeParse(value);
  if (!result.success) {
    throw new Error(
      `apps/web/curated-collections.json is invalid: ${z.prettifyError(result.error)}`
    );
  }

  return result.data;
}

/**
 * The collections the operator lists in `apps/web/curated-collections.json`, checked when this
 * module loads, so a bad entry fails the build that prerenders the home page.
 */
export const CURATED_COLLECTIONS: readonly CuratedCollection[] =
  parseCuratedCollections(curatedCollectionsFile);
