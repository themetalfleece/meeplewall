import { z } from "zod";

/** Whether a stored game's cover is still to come, as `GET /api/cover/[gId]/events` streams it. */
export const coverStatusSchema = z.object({ pending: z.boolean() });

export type CoverStatus = z.infer<typeof coverStatusSchema>;
