// Fetches one game live over XMLAPI2 `thing` and prints what the client parsed, plus the box
// size it cross-checks. Usage: pnpm --filter @meeplewall/sync-worker dev-fetch <bggId>
import { crossCheckBoxSize } from "@meeplewall/boardgamegeek/box-dimensions";
import { createPoliteHttpClient } from "@meeplewall/boardgamegeek/http";
import { createBggThingClient } from "@meeplewall/boardgamegeek/thing";
import { z } from "zod";
import { requireVariable } from "./read-variable.ts";

const userAgent = requireVariable("BGG_USER_AGENT");
const token = requireVariable("BGG_API_TOKEN");

const bggIdArgument = z.coerce
  .number()
  .int()
  .positive()
  .safeParse(process.argv[2]);

if (!bggIdArgument.success) {
  throw new Error("Usage: dev-fetch <bggId>");
}

// One request, at the worker's own pace.
const client = createBggThingClient({
  http: createPoliteHttpClient({ userAgent, requestsPerSecond: 0.5 }),
  token,
});
const { things, rejected, others } = await client.fetchThings({
  bggIds: [bggIdArgument.data],
});
const [thing] = things;
const [other] = others;

if (other !== undefined) {
  throw new Error(
    `BGG lists ${bggIdArgument.data} as ${other.type}, not a board game`
  );
}
if (thing === undefined) {
  throw new Error(
    rejected.length > 0
      ? `BGG's answer for ${bggIdArgument.data} did not parse: ${rejected.map((entry) => entry.reason).join("; ")}`
      : `BGG has no game with id ${bggIdArgument.data}`
  );
}

const { versions, ...game } = thing;

console.dir(
  {
    game: { ...game, description: `${game.description.slice(0, 120)}...` },
    versionCount: versions.length,
    box: crossCheckBoxSize({ versions, title: game.name }),
  },
  { depth: null }
);
