import { customType } from "drizzle-orm/pg-core";
import { z } from "zod";

/**
 * BGG's "User Suggested Number of Players" poll, stored as BGG served it: one entry per player
 * count, `players` written as BGG writes it (`"4"`, or `"4+"` for more than the box's maximum),
 * with the raw vote counts, so other math can be done on it later.
 */
export const playerCountPollSchema = z.object({
  totalVotes: z.number().int().nonnegative(),
  results: z.array(
    z.object({
      players: z.string().min(1),
      best: z.number().int().nonnegative(),
      recommended: z.number().int().nonnegative(),
      notRecommended: z.number().int().nonnegative(),
    })
  ),
});

export type PlayerCountPoll = z.output<typeof playerCountPollSchema>;

/**
 * A jsonb column holding a `PlayerCountPoll`, checked against its schema on every write and every
 * read, so a malformed poll never reaches the table or a page.
 */
export const playerCountPollColumn = customType<{
  data: PlayerCountPoll;
  driverData: unknown;
}>({
  dataType() {
    return "jsonb";
  },
  toDriver(poll) {
    return JSON.stringify(playerCountPollSchema.parse(poll));
  },
  fromDriver(stored) {
    return playerCountPollSchema.parse(stored);
  },
});
