import { cookies } from "next/headers";
import { SPLIT_COOKIE } from "./CollectionSplit.constants";
import { parseStoredShare, splitShareRule } from "./CollectionSplit.data";

/**
 * The share the visitor's cookie keeps, as a style rule the split inherits, so the server's HTML
 * opens the game's pane at it and hydrating moves nothing. Renders nothing without the cookie.
 * It reads the request, so it streams in its own boundary.
 */
export async function SplitShareRule() {
  const jar = await cookies();
  const share = parseStoredShare(jar.get(SPLIT_COOKIE.name)?.value ?? null);
  if (share === null) {
    return null;
  }

  return <style>{splitShareRule(share)}</style>;
}
