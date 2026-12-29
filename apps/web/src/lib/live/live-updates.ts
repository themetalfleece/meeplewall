import { type Change, listenForChanges } from "@meeplewall/db/changes";
import { ChangeHub } from "@meeplewall/live-updates/change-hub";
import { LiveStreams } from "@meeplewall/live-updates/streams";
import { databaseUrl, isDeployed } from "@/lib/config/env";
import { logError } from "@/lib/errors/logger";
import { ipCountingKey, readClientIp } from "@/lib/security/client-ip";
import { refusalResponse } from "@/lib/sync/visitor-start";

/**
 * How many streams the server holds, and how many one address holds. A page past either polls
 * instead, so the limits cost a visitor a second or two and never the page. An office or a phone
 * network behind one address is why the second is not lower.
 */
const STREAM_LIMITS = { total: 500, perClient: 20 };

/** How long opening the connection that hears the changes may take. */
const LISTEN_CONNECT_MILLISECONDS = 10_000;

/** A page refused a stream polls meanwhile, and its own growing wait tries the stream again. */
const REFUSED_RETRY_AFTER_SECONDS = 30;

/** At most one line a minute for each kind of failure, since every open stream meets the same one. */
const FAILURE_LOG_GAP_MILLISECONDS = 60_000;

/** What a host or a terminal stops the server with, both of which Next finishes its requests on. */
const STOP_SIGNALS = ["SIGTERM", "SIGINT"] as const;

interface LiveUpdates {
  hub: ChangeHub<Change>;
  streams: LiveStreams;
}

declare global {
  // Next evaluates this module once per server layer, and the limits and the one database
  // connection hold for the process.
  var meeplewallLiveUpdates: LiveUpdates | undefined;
}

function logSometimes(message: string): (error: unknown) => void {
  let lastLoggedAt: number | undefined;

  return (error) => {
    const now = Date.now();
    if (
      lastLoggedAt !== undefined &&
      now - lastLoggedAt < FAILURE_LOG_GAP_MILLISECONDS
    ) {
      return;
    }
    lastLoggedAt = now;
    logError({ message, error });
  };
}

function liveUpdates(): LiveUpdates {
  globalThis.meeplewallLiveUpdates ??= {
    hub: new ChangeHub<Change>({
      listen: (handlers) =>
        listenForChanges({
          connectionString: databaseUrl(),
          connectMilliseconds: LISTEN_CONNECT_MILLISECONDS,
          ...handlers,
        }),
      onError: logSometimes("Listening for changes failed"),
    }),
    streams: new LiveStreams({
      limits: STREAM_LIMITS,
      onError: logSometimes("Reading a status for a stream failed"),
    }),
  };

  return globalThis.meeplewallLiveUpdates;
}

/**
 * Answers with a stream of the status `read` gives, sent again whenever a change `isAffected`
 * accepts made it differ, until `isFinal`. With `rereadAfterMs` it also reads that long after each
 * such change, for a status whose last step lands just after it is announced. A request past a limit answers 503 `busy` with
 * `Retry-After`. A `HEAD`, which Next answers through `GET`, opens no stream.
 */
export function liveResponse<Status>({
  request,
  read,
  isFinal,
  isAffected,
  rereadAfterMs,
}: {
  request: Request;
  read: () => Promise<Status>;
  isFinal: (status: Status) => boolean;
  isAffected: (change: Change) => boolean;
  rereadAfterMs?: number;
}): Response {
  if (request.method === "HEAD") {
    return new Response(null, {
      headers: { "Content-Type": "text/event-stream; charset=utf-8" },
    });
  }
  const address = readClientIp({
    headers: request.headers,
    production: isDeployed(),
  });
  const { hub, streams } = liveUpdates();
  const response = streams.respond<Status>({
    // Requests with no address share one allowance.
    clientKey: address === null ? "" : ipCountingKey(address),
    signal: request.signal,
    read,
    isFinal,
    subscribe: (onChange) => {
      let reread: ReturnType<typeof setTimeout> | undefined;
      const unsubscribe = hub.subscribe((change) => {
        if (change !== null && !isAffected(change)) {
          return;
        }
        onChange();
        if (rereadAfterMs !== undefined) {
          clearTimeout(reread);
          reread = setTimeout(onChange, rereadAfterMs);
        }
      });

      return () => {
        clearTimeout(reread);
        unsubscribe();
      };
    },
  });

  return (
    response ??
    refusalResponse({
      refusal: "busy",
      status: 503,
      retryAfterSeconds: REFUSED_RETRY_AFTER_SECONDS,
    })
  );
}

/**
 * Ends every stream and stops listening, once the process is told to stop: Next waits for every
 * open response before it exits, and would wait on these until it is killed.
 */
export async function closeLiveUpdates(): Promise<void> {
  // Made here when no page has asked yet, so one that asks while the process stops is refused.
  const { hub, streams } = liveUpdates();
  streams.closeAll();
  await hub.close();
}

/** Closes the live updates once the process is told to stop. Called once, as the server starts. */
export function closeLiveUpdatesOnStop(): void {
  for (const signal of STOP_SIGNALS) {
    process.once(signal, () => {
      // The process is on its way out, so a connection that will not close is left to it.
      closeLiveUpdates().catch(() => undefined);
    });
  }
}
