import type { SyncRequester } from "@meeplewall/collection-sync/request-sync";
import { type Database, isDatabaseTimeout } from "@meeplewall/db/database";
import { z } from "zod";
import { ipHashSecret, isDeployed } from "@/lib/config/env";
import { logError } from "@/lib/errors/logger";
import { hashIp, readClientIp } from "@/lib/security/client-ip";
import {
  MAX_TOKEN_LENGTH,
  type TurnstileAction,
  verifyTurnstileToken,
} from "@/lib/security/turnstile";
import { NO_STORE_HEADERS } from "@/lib/server/responses";
import { getDatabase } from "@/lib/server/services";
import { UNAVAILABLE_RETRY_AFTER_SECONDS } from "@/lib/server/unavailable-page";

/** The refusals every start route can answer: a cap or the database's time, and the bot check. */
export type VisitorStartRefusal =
  "busy" | "verify_failed" | "verify_unavailable";

/** The body a start route takes: the visitor's Turnstile token. */
const startBodySchema = z.object({ token: z.string().max(MAX_TOKEN_LENGTH) });

/** The most of a start route's body it reads: the longest token, with room for the JSON around it. */
const MAX_START_BODY_BYTES = 2 * MAX_TOKEN_LENGTH;

/**
 * A start route's refusal, `{ refusal }`, never cached, with `Retry-After` when the visitor may
 * try again after a known wait.
 */
export function refusalResponse<Refusal extends string>({
  refusal,
  status,
  retryAfterSeconds,
}: {
  refusal: Refusal;
  status: number;
  retryAfterSeconds?: number;
}): Response {
  const headers = new Headers(NO_STORE_HEADERS);
  if (retryAfterSeconds !== undefined) {
    headers.set("Retry-After", String(retryAfterSeconds));
  }

  return Response.json({ refusal }, { status, headers });
}

/** The body as text, or null once it runs past `MAX_START_BODY_BYTES`, the rest left unread. */
async function readStartBody(request: Request): Promise<string | null> {
  if (request.body === null) {
    return null;
  }
  const decoder = new TextDecoder();
  const reader = request.body.getReader();
  let text = "";
  let size = 0;
  for (;;) {
    // Each chunk follows the one before it.
    const { done, value } = await reader.read();
    if (done) {
      return text + decoder.decode();
    }
    size += value.byteLength;
    if (size > MAX_START_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

async function readToken(request: Request): Promise<string | null> {
  try {
    const body = await readStartBody(request);
    if (body === null) {
      return null;
    }
    const parsed = startBodySchema.safeParse(JSON.parse(body));
    if (!parsed.success) {
      return null;
    }
    return parsed.data.token;
  } catch {
    return null;
  }
}

/** A visitor's request to start work that costs a BGG request, as a start route hands it on. */
export interface VisitorStart {
  request: Request;
  /** The Turnstile action the visitor's token must have been issued for. */
  action: TurnstileAction;
  /**
   * The constant log messages for a request that failed and one that ran out of the database's
   * time, and the fields naming what was asked for. Never the IP, its hash or the token.
   */
  log: {
    failed: string;
    timedOut: string;
    fields: Record<string, string | number>;
  };
  /** An answer given before the bot check, such as a name that cannot be synced, or null to go on. */
  answerBeforeCheck?: (database: Database) => Promise<Response | null>;
  /** Queues the work for a visitor who passed the bot check, and answers the route. */
  start: (options: {
    database: Database;
    requester: SyncRequester;
  }) => Promise<Response>;
}

/**
 * Handles a visitor's request to start a sync or a game fetch, for every start route. In order:
 * `answerBeforeCheck` may answer first; a request with no client IP on a deployed site
 * (`isDeployed`), no token, or a token siteverify rejects for `action` answers 403
 * `verify_failed`; one siteverify could not check answers 503 `verify_unavailable`. Only then
 * does `start` run, with the visitor's IP hash as a verified requester. A request that runs out
 * of the database's time anywhere (getting a connection, a read, or waiting on the request lock
 * behind another holder) answers 503 `busy` with `Retry-After`, as a cap would, so the visitor is
 * offered a retry. Any other failure is logged, then thrown again as an error that names no bound
 * value.
 */
export async function startForVisitor(
  options: VisitorStart
): Promise<Response> {
  try {
    return await startVerified(options);
  } catch (error) {
    if (!isDatabaseTimeout(error)) {
      // Next logs what a route throws as it is, and a failed query's message lists its bound
      // values, the IP hash among them, so the error is logged here and replaced.
      logError({
        message: options.log.failed,
        error,
        fields: options.log.fields,
      });
      throw new Error(options.log.failed);
    }
    return busyResponse({
      message: options.log.timedOut,
      error,
      fields: options.log.fields,
    });
  }
}

function busyResponse({
  message,
  error,
  fields,
}: {
  message: string;
  error: unknown;
  fields: Record<string, string | number>;
}): Response {
  logError({ message, error, fields });

  return refusalResponse<VisitorStartRefusal>({
    refusal: "busy",
    status: 503,
    retryAfterSeconds: UNAVAILABLE_RETRY_AFTER_SECONDS,
  });
}

/**
 * Runs a status read for a route that a page polls. A read that runs out of the database's time
 * is logged once, under the constant `timedOut` message with `fields`, and answers 503 `busy` with
 * `Retry-After`, never cached, so the page keeps polling; any other failure is thrown as it is.
 */
export async function readOrBusy({
  read,
  timedOut,
  fields,
}: {
  read: () => Promise<Response>;
  timedOut: string;
  fields: Record<string, string | number>;
}): Promise<Response> {
  try {
    return await read();
  } catch (error) {
    if (!isDatabaseTimeout(error)) {
      throw error;
    }
    return busyResponse({ message: timedOut, error, fields });
  }
}

async function startVerified({
  request,
  action,
  answerBeforeCheck,
  start,
}: VisitorStart): Promise<Response> {
  const database = getDatabase();
  if (answerBeforeCheck !== undefined) {
    const answer = await answerBeforeCheck(database);
    if (answer !== null) {
      return answer;
    }
  }

  const address = readClientIp({
    headers: request.headers,
    production: isDeployed(),
  });
  const token = await readToken(request);
  if (address === null || token === null) {
    return refusalResponse<VisitorStartRefusal>({
      refusal: "verify_failed",
      status: 403,
    });
  }
  const verdict = await verifyTurnstileToken({
    token,
    action,
    remoteIp: address,
  });
  if (verdict === "failed") {
    return refusalResponse<VisitorStartRefusal>({
      refusal: "verify_failed",
      status: 403,
    });
  }
  if (verdict === "unavailable") {
    return refusalResponse<VisitorStartRefusal>({
      refusal: "verify_unavailable",
      status: 503,
    });
  }

  return start({
    database,
    requester: {
      verified: true,
      ipHash: hashIp({ address, secret: ipHashSecret() }),
    },
  });
}
