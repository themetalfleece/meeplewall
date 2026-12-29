import { z } from "zod";

/**
 * Where a game's fetch stands, as `GET /api/game-fetch/[gId]` answers it and a waiting page
 * parses it. `stored` carries the game's canonical path; `not_found` why BGG has no board game
 * under the id (`unknown`, or `not_board_game` for another kind of thing); `unavailable` the
 * seconds until BGG may be asked again; `queued` and `running` a fetch waiting or under way;
 * `idle` that nothing is stored, marked or queued for the id. Client code: no server import.
 */
export const gameFetchStatusSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("stored"), path: z.string() }),
  z.object({
    state: z.literal("not_found"),
    kind: z.enum(["unknown", "not_board_game"]),
  }),
  z.object({
    state: z.literal("unavailable"),
    retryAfterSeconds: z.number().int().nonnegative(),
  }),
  z.object({ state: z.literal("running") }),
  z.object({ state: z.literal("queued") }),
  z.object({ state: z.literal("idle") }),
]);

export type GameFetchStatusBody = z.infer<typeof gameFetchStatusSchema>;

/**
 * Why `POST /api/game-fetch/[gId]` queued nothing, when it was not about the game: `busy` that a
 * cap refused it or the database ran out of time, `unavailable` that BGG could not give the game
 * within the hour, `verify_failed` that the bot check failed, `verify_unavailable` that it could
 * not be run.
 */
export const gameFetchRefusalSchema = z.object({
  refusal: z.enum([
    "busy",
    "unavailable",
    "verify_failed",
    "verify_unavailable",
  ]),
});

export type GameFetchRefusal = z.infer<
  typeof gameFetchRefusalSchema
>["refusal"];
