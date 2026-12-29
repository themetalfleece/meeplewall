import {
  type GameFetchStatus,
  readGameFetchStatus,
} from "@meeplewall/collection-sync/request-game";
import { routes } from "@/lib/navigation/route-params";
import { getDatabase } from "@/lib/server/services";
import type { GameFetchStatusBody } from "./game-fetch-status";

/** The answer body for a fetch's state, a stored game's name turned into its canonical path. */
export function toGameFetchStatusBody({
  bggId,
  status,
}: {
  bggId: number;
  status: GameFetchStatus;
}): GameFetchStatusBody {
  if (status.state === "stored") {
    return { state: "stored", path: routes.game({ bggId, name: status.name }) };
  }

  return status;
}

/** Reads where a game's fetch stands, for the status route and its stream. */
export async function readGameFetch({
  bggId,
}: {
  bggId: number;
}): Promise<GameFetchStatusBody> {
  const status = await readGameFetchStatus(getDatabase(), { bggId });

  return toGameFetchStatusBody({ bggId, status });
}
