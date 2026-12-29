/**
 * The digest Next gives an error from a server render, which joins the browser's log line to
 * the server's; null for anything else, such as a value client code threw.
 */
export function readDigest(error: unknown): string | null {
  if (
    error instanceof Error &&
    "digest" in error &&
    typeof error.digest === "string"
  ) {
    return error.digest;
  }

  return null;
}
