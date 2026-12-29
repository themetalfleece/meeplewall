/**
 * The server logger: structured JSON logs on stdout and stderr, one object per line, for the host
 * to collect. It reads `LOG_LEVEL` through `@/lib/config/env`, so client code logs through `./logger.client`
 * instead (`client-boundary.test.ts` holds that).
 */

import { logLevel } from "@/lib/config/env";

type LogFields = Record<string, string | number | boolean | null>;

/** An error logged through `logError`, whole, for the error reporter. */
export interface ReportedError {
  message: string;
  error: unknown;
  fields: LogFields | undefined;
}

/** Sends a logged error on to the error reporter. */
export type ServerErrorReporter = (reported: ReportedError) => void;

// Next evaluates this module once per server layer, so the reporter `register` installs is kept in
// one slot on `globalThis`, which every copy reads.
const REPORTER_KEY = Symbol.for("@meeplewall/web/server-error-reporter");

interface ReporterSlot {
  reporter: ServerErrorReporter | null;
}

function isReporterSlot(value: unknown): value is ReporterSlot {
  return typeof value === "object" && value !== null && "reporter" in value;
}

function reporterSlot(): ReporterSlot {
  const existing: unknown = Reflect.get(globalThis, REPORTER_KEY);
  if (isReporterSlot(existing)) {
    return existing;
  }
  const slot: ReporterSlot = { reporter: null };
  Reflect.set(globalThis, REPORTER_KEY, slot);

  return slot;
}

/**
 * Installs the reporter every `logError` also hands its error to, or removes it with `null`.
 * `instrumentation.ts` installs Sentry's when error reporting is on.
 */
export function setServerErrorReporter(
  reporter: ServerErrorReporter | null
): void {
  reporterSlot().reporter = reporter;
}

/** Hands the error to the installed reporter. A reporter that throws loses only this report. */
function report(reported: ReportedError): void {
  const { reporter } = reporterSlot();
  if (reporter === null) {
    return;
  }
  try {
    reporter(reported);
  } catch {
    // A log call never throws, and the line above is already written.
  }
}

/**
 * drizzle-orm's failed-query error, told apart by its shape: its message, and so its stack, lists
 * the query's bound values, which can hold a username or an IP hash.
 */
function failedQueryOf(error: Error): { query: string; cause: unknown } | null {
  if (
    !("query" in error) ||
    typeof error.query !== "string" ||
    !("params" in error)
  ) {
    return null;
  }

  return { query: error.query, cause: error.cause };
}

/** An error's stack frames alone: the first lines repeat its message, bound values and all. */
function stackFramesOf(error: Error): string[] {
  if (typeof error.stack !== "string") {
    return [];
  }
  const messageLineCount = error.message.split("\n").length;

  return error.stack.split("\n").slice(messageLineCount);
}

/** A failed query's cause: its message and Postgres code, or a nested failed query in full. */
function describeQueryCause(cause: unknown): string {
  if (cause === undefined) {
    return "unknown cause";
  }
  if (!(cause instanceof Error) || failedQueryOf(cause) !== null) {
    return describeError(cause);
  }
  const code = Reflect.get(cause, "code");

  return typeof code === "string"
    ? `${cause.message} (code ${code})`
    : cause.message;
}

function describeError(error: unknown): string {
  if (error instanceof Error) {
    const failedQuery = failedQueryOf(error);
    if (failedQuery !== null) {
      return [
        `Failed query: ${failedQuery.query}`,
        ...stackFramesOf(error),
        `cause: ${describeQueryCause(failedQuery.cause)}`,
      ].join("\n");
    }

    return error.stack ?? error.message;
  }

  return String(error);
}

/** Written only when LOG_LEVEL is info. */
export function logInfo({
  message,
  fields,
}: {
  message: string;
  fields?: LogFields;
}): void {
  if (logLevel() !== "info") {
    return;
  }

  console.log(
    JSON.stringify({
      level: "info",
      time: new Date().toISOString(),
      message,
      ...fields,
    })
  );
}

/** Written when LOG_LEVEL is info or warn. */
export function logWarn({
  message,
  error,
  fields,
}: {
  message: string;
  error?: unknown;
  fields?: LogFields;
}): void {
  if (logLevel() === "error") {
    return;
  }

  console.warn(
    JSON.stringify({
      level: "warn",
      time: new Date().toISOString(),
      message,
      ...fields,
      error: error === undefined ? undefined : describeError(error),
    })
  );
}

/** Written at every LOG_LEVEL, then handed to the error reporter when one is installed. */
export function logError({
  message,
  error,
  fields,
}: {
  message: string;
  error: unknown;
  fields?: LogFields;
}): void {
  console.error(
    JSON.stringify({
      level: "error",
      time: new Date().toISOString(),
      message,
      ...fields,
      error: describeError(error),
    })
  );
  report({ message, error, fields });
}

/**
 * Writes which route a request's error came from, at every LOG_LEVEL: its shape (`/u/[uId]`), never
 * its address, which may name a user. Next prints the error itself with the same digest, and the
 * reporter gets it from `onRequestError`, so neither is repeated here. An error Next throws to steer
 * a render, whose digest is a name and not a number, is none.
 */
export function logRequestError({
  error,
  method,
  route,
}: {
  error: unknown;
  method: string;
  route: string;
}): void {
  const digest = digestOf(error);
  if (digest !== null && !/^\d/.test(digest)) {
    return;
  }

  console.error(
    JSON.stringify({
      level: "error",
      time: new Date().toISOString(),
      message: "Request failed",
      method,
      route,
      digest,
    })
  );
}

/** The digest Next gives an error it handled, which its error page shows too, or null. */
function digestOf(error: unknown): string | null {
  if (!(error instanceof Error)) {
    return null;
  }
  const digest: unknown = Reflect.get(error, "digest");

  return typeof digest === "string" ? digest : null;
}

/** How deep a chain of causes is followed, so one that loops ends. */
const MAX_CAUSE_DEPTH = 5;

/** Whether an error, or an error that caused it, is a failed query with its bound values. */
function carriesBoundValues(error: unknown, depth = 0): error is Error {
  if (!(error instanceof Error) || depth > MAX_CAUSE_DEPTH) {
    return false;
  }

  return (
    failedQueryOf(error) !== null || carriesBoundValues(error.cause, depth + 1)
  );
}

/** What the console prints for a value: a failed query without its bound values, else the value. */
function withoutBoundValues(value: unknown): unknown {
  if (!carriesBoundValues(value)) {
    return value;
  }
  const lines = [describeError(value)];
  if (failedQueryOf(value) === null) {
    lines.push(`cause: ${String(withoutBoundValues(value.cause))}`);
  }
  const digest = digestOf(value);
  if (digest !== null) {
    lines.push(`digest: ${digest}`);
  }

  return lines.join("\n");
}

// Marks the console's own method once replaced, since Next evaluates this module more than once.
const MASKED_KEY = Symbol.for("@meeplewall/web/console-masked");

/**
 * Has `console.error` leave out a failed query's bound values, which can hold a username or an IP
 * hash. Next prints whatever a request throws by itself, before any hook of the app's sees it.
 */
export function maskConsoleErrors(): void {
  const print = console.error;
  if (Reflect.has(print, MASKED_KEY)) {
    return;
  }
  function printMasked(...values: unknown[]): void {
    print.apply(console, values.map(withoutBoundValues));
  }
  Reflect.set(printMasked, MASKED_KEY, true);
  console.error = printMasked;
}
