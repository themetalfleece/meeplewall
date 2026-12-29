/**
 * Where `proxy` rewrites an unknown user's collection, a malformed game id or one BGG has no board
 * game under: no route, so Next answers 404 with the root not-found page.
 */
export const NOT_FOUND_PATH = "/u-unknown";
