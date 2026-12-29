/** Cloudflare's script, rendered explicitly so a widget exists only while a token is asked for. */
export const TURNSTILE_SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** How long a token request waits for the script before counting the check as failed. */
export const SCRIPT_LOAD_TIMEOUT_MS = 10_000;
