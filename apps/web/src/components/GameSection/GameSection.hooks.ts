import { useLayoutEffect, useState } from "react";
import { expectedGameTitle } from "@/lib/game/game-link";

/**
 * The title to hold room for while the game at `pathname`, or at the window's address, loads
 * (`expectedGameTitle`): empty on the server, and set before the browser draws.
 */
export function useExpectedTitle(pathname: string | null): string {
  const [title, setTitle] = useState("");

  useLayoutEffect(() => {
    const expected = expectedGameTitle(pathname ?? window.location.pathname);
    // Kept as the pane leaves with the game given up, when nothing says its name any more.
    if (expected !== null) {
      setTitle(expected);
    }
  }, [pathname]);

  return title;
}
