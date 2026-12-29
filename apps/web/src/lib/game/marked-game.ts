import { io } from "next/cache";
import { withinReadGrace } from "@/lib/server/read-grace";
import type { GameReadState } from "./game-read-header";
import { checkGamePath } from "./game-redirect";
import { loadGame } from "./games";

/**
 * Whether a game's own page should show the not-found page although the proxy let it through: the
 * proxy's read failed or was not answered, the page's own read finds no stored game, and a fresh mark says BGG has no
 * board game under the id. The game is read first, so a page with a cached copy never waits on a
 * database that is still down. False when the mark cannot be read either. After
 * a database that did not answer the proxy, each of the two reads gets a moment and no longer
 * (`withinReadGrace`), so the page's wait stays bounded.
 *
 * @throws The error of the page's own read of the game, when that fails.
 */
export async function isMarkedAfterFailedRead({
  bggId,
  gameRead,
}: {
  bggId: number;
  gameRead: GameReadState;
}): Promise<boolean> {
  if (gameRead !== "unread" && gameRead !== "unanswered") {
    return false;
  }
  const game = await withinReadGrace({
    gameRead,
    read: () => loadGame({ bggId }),
  });
  if (game !== null) {
    return false;
  }
  // A failed read logs a line that takes the time, which Next refuses while it prerenders the page
  // unless the read is marked as request-time first.
  await io();
  try {
    const check = await withinReadGrace({
      gameRead,
      read: () => checkGamePath({ bggId, collection: null }),
    });

    return check.kind === "not_found";
  } catch {
    // The mark was not answered in time: `checkGamePath` logs any failure of its own.
    return false;
  }
}
