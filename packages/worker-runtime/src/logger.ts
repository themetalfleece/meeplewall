/** Most verbose first: a logger at one level drops everything before it. */
export const LOG_LEVELS = ["info", "warn", "error"] as const;

export type LogLevel = (typeof LOG_LEVELS)[number];

export type LogFields = Record<string, string | number | boolean | null>;

/** Writes one JSON object per line, for whatever collects the container's stdout. */
export class JsonLogger {
  readonly #write: (line: string) => void;
  readonly #lowestRank: number;

  /** Logs `level` and everything more severe. */
  constructor({
    write,
    level,
  }: { write: (line: string) => void; level: LogLevel }) {
    this.#write = write;
    this.#lowestRank = LOG_LEVELS.indexOf(level);
  }

  info(message: string, fields: LogFields = {}): void {
    this.#log({ level: "info", message, fields });
  }

  warn(message: string, fields: LogFields = {}): void {
    this.#log({ level: "warn", message, fields });
  }

  error(message: string, fields: LogFields = {}): void {
    this.#log({ level: "error", message, fields });
  }

  #log({
    level,
    message,
    fields,
  }: {
    level: LogLevel;
    message: string;
    fields: LogFields;
  }): void {
    if (LOG_LEVELS.indexOf(level) < this.#lowestRank) {
      return;
    }

    // The fixed keys come last so a field can never overwrite them.
    const entry = { ...fields, time: new Date().toISOString(), level, message };
    this.#write(`${JSON.stringify(entry)}\n`);
  }
}

/**
 * drizzle-orm's failed-query error, told apart by its shape: its message lists the query's bound
 * values, which can hold a username or an IP hash.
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

/** A readable message for anything thrown; a failed query keeps its text and cause, never its bound values. */
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    const failedQuery = failedQueryOf(error);
    if (failedQuery !== null) {
      return `Failed query: ${failedQuery.query}; cause: ${describeQueryCause(failedQuery.cause)}`;
    }

    return error.message;
  }

  return String(error);
}
