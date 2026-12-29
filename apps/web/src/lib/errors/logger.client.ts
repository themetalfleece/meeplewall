/**
 * The browser logger, for client components and the hooks and modules they import. It reads no
 * env variable, so nothing of `@/lib/config/env` reaches a client bundle (`client-boundary.test.ts` holds
 * that). Each entry is written to the console as one JSON line, as the server logger writes it,
 * and handed to the sink, when one is set.
 */

type LogFields = Record<string, string | number | boolean | null>;

type ClientLogLevel = "warn" | "error";

/** One entry as the sink receives it: the thrown value whole, so a sink can keep its stack. */
export interface ClientLogEntry {
  level: ClientLogLevel;
  message: string;
  error: unknown;
  fields: LogFields;
}

export type ClientLogSink = (entry: ClientLogEntry) => void;

let currentSink: ClientLogSink | null = null;

/**
 * Sets where browser entries go besides the console, or clears it with `null`. The browser's error
 * reporting sets it when the build has a Sentry DSN (`./browser-error-reporting`).
 */
export function setClientLogSink(sink: ClientLogSink | null): void {
  currentSink = sink;
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    return error.stack ?? error.message;
  }

  return String(error);
}

/**
 * A thrown value that cannot be turned into text, a failing console or a failing sink drops that
 * part of the entry: a log call never throws.
 */
function write(entry: ClientLogEntry): void {
  try {
    const line = JSON.stringify({
      level: entry.level,
      time: new Date().toISOString(),
      message: entry.message,
      ...entry.fields,
      error: entry.error === undefined ? undefined : describeError(entry.error),
    });
    if (entry.level === "error") {
      console.error(line);
    } else {
      console.warn(line);
    }
  } catch {
    // The line could not be built or written: the sink may still take the entry.
  }

  const sink = currentSink;
  if (sink === null) {
    return;
  }
  try {
    sink(entry);
  } catch {
    // The console has the entry, if its line could be written.
  }
}

/** A failure the app must fix. */
export function logError({
  message,
  error,
  fields = {},
}: {
  message: string;
  error: unknown;
  fields?: LogFields;
}): void {
  write({ level: "error", message, error, fields });
}

/** A best-effort step that failed and recovers on its own, such as a refused storage write. */
export function logWarn({
  message,
  error,
  fields = {},
}: {
  message: string;
  error?: unknown;
  fields?: LogFields;
}): void {
  write({ level: "warn", message, error, fields });
}
