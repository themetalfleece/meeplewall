// What an error report may carry, for the web server, the browser and both workers: a username
// never leaves in a path, a query or a field, a failed query's bound values never leave at all, and
// the request keeps its method and path alone. The shapes below are the parts of a Sentry event and
// breadcrumb this reads, so the package needs no SDK; each SDK's own event type is assignable to
// them.

/** A breadcrumb as the SDKs record one: a console line, a fetch, a navigation. */
export interface ScrubbableBreadcrumb {
  category?: string;
  message?: string;
  data?: Record<string, unknown>;
}

interface ScrubbableStackFrame {
  filename?: string;
  abs_path?: string;
  vars?: Record<string, unknown>;
}

interface ScrubbableException {
  value?: string;
  stacktrace?: { frames?: ScrubbableStackFrame[] };
}

interface ScrubbableRequest {
  method?: string;
  url?: string;
}

/** The parts of an error event that can carry personal data. */
export interface ScrubbableEvent {
  message?: string;
  logentry?: { message?: string; params?: unknown[] };
  transaction?: string;
  request?: ScrubbableRequest;
  exception?: { values?: ScrubbableException[] };
  breadcrumbs?: ScrubbableBreadcrumb[];
  contexts?: Record<string, Record<string, unknown> | undefined>;
  tags?: Record<string, unknown>;
  extra?: Record<string, unknown>;
  user?: unknown;
}

/** What a masked value is replaced with, the word Sentry's own scrubbing uses. */
export const FILTERED = "[Filtered]";

/**
 * Every route whose next segment is a BGG username: a collection and its game pages
 * (`/u/<name>`, `/u/<name>/g/<id>`), the old collection address (`/collection/user/<name>`, which
 * is also BGG's own), BGG's profile addresses (`/profile/<name>`, `/user/<name>`) and the sync, refresh and view routes (`/api/sync|refresh|view/<name>`). A
 * segment that is already a route pattern (`[uId]`, `:uId`) is left as it is. A new route with a
 * username in its path is added here.
 */
const USERNAME_PATH =
  /(\/(?:u|collection\/user|user|profile|api\/(?:sync|refresh|view))\/)(?![[:])[^/?#\s"'`<>]+/g;

/** The query value a BGG request names a user in: `username=` for a collection, `/user?name=` for the user. */
const USERNAME_QUERY = /([?&;]username=|\/user\?name=)[^&#\s"'`<>]*/gi;

/**
 * drizzle-orm's failed-query message, `Failed query: <sql>\nparams: <values>`: the values, which
 * can hold a username or an IP hash, run to the end of the text.
 */
const FAILED_QUERY_PARAMS = /(Failed query: [\s\S]*?\nparams: )[\s\S]*/;

/** Fields the apps log beside an error that name a person, compared in lower case. */
const DROPPED_KEYS: ReadonlySet<string> = new Set(["username", "iphash"]);

/** Past this depth a nested value is not read but replaced, so nothing unread is sent. */
const MAX_DEPTH = 8;

/** Replaces the username in every path that carries one with `:uId`, as the route names it. */
export function redactUsernamePaths(text: string): string {
  return text.replace(USERNAME_PATH, "$1:uId");
}

/**
 * Scrubs one piece of text: usernames in paths become `:uId`, a user named in a BGG
 * request's query and a failed query's bound values become `[Filtered]`.
 */
export function scrubText(text: string): string {
  return redactUsernamePaths(text)
    .replace(USERNAME_QUERY, `$1${FILTERED}`)
    .replace(FAILED_QUERY_PARAMS, `$1${FILTERED}`);
}

function isDroppedKey(key: string): boolean {
  return DROPPED_KEYS.has(key.toLowerCase());
}

function scrubValue({
  value,
  depth,
}: {
  value: unknown;
  depth: number;
}): unknown {
  if (typeof value === "string") {
    return scrubText(value);
  }
  if (typeof value !== "object" || value === null) {
    return value;
  }
  if (depth >= MAX_DEPTH) {
    return FILTERED;
  }
  if (Array.isArray(value)) {
    return value.map((item) => scrubValue({ value: item, depth: depth + 1 }));
  }

  return scrubRecord({ record: value, depth: depth + 1 });
}

/** A copy of `record` without the dropped keys, every string in it scrubbed, at any depth. */
function scrubRecord({
  record,
  depth,
}: {
  record: object;
  depth: number;
}): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(record)
      .filter(([key]) => !isDroppedKey(key))
      .map(([key, value]) => [key, scrubValue({ value, depth })])
  );
}

function scrubContexts(
  contexts: Record<string, Record<string, unknown> | undefined>
): Record<string, Record<string, unknown> | undefined> {
  return Object.fromEntries(
    Object.entries(contexts)
      .filter(([key]) => !isDroppedKey(key))
      .map(([key, context]) => [
        key,
        context === undefined
          ? undefined
          : scrubRecord({ record: context, depth: 1 }),
      ])
  );
}

/** The path alone: no query, no fragment, the username redacted. */
function scrubUrl(url: string): string {
  const end = url.search(/[?#]/);
  const withoutQuery = end === -1 ? url : url.slice(0, end);

  return redactUsernamePaths(withoutQuery);
}

/** The request's method and path, and nothing else: no query, cookies, headers, body or env. */
function scrubRequest(request: ScrubbableRequest): ScrubbableRequest {
  const scrubbed: ScrubbableRequest = {};
  if (request.method !== undefined) {
    scrubbed.method = request.method;
  }
  if (request.url !== undefined) {
    scrubbed.url = scrubUrl(request.url);
  }

  return scrubbed;
}

/** A captured message's text, scrubbed; its parameters, which are values, are dropped. */
function scrubLogEntry(logEntry: { message?: string }): { message?: string } {
  if (logEntry.message === undefined) {
    return {};
  }

  return { message: scrubText(logEntry.message) };
}

function scrubException(exception: ScrubbableException): void {
  if (exception.value !== undefined) {
    exception.value = scrubText(exception.value);
  }
  for (const frame of exception.stacktrace?.frames ?? []) {
    delete frame.vars;
    // A browser frame in the page's own inline script is named by the page's address.
    if (frame.filename !== undefined) {
      frame.filename = scrubUrl(frame.filename);
    }
    if (frame.abs_path !== undefined) {
      frame.abs_path = scrubUrl(frame.abs_path);
    }
  }
}

/**
 * The `beforeBreadcrumb` of every app: drops console breadcrumbs, which repeat log lines whole,
 * and scrubs the message and every string in the data of the rest (a fetch's URL, a navigation's
 * paths), dropping username and IP hash fields.
 */
export function scrubBreadcrumb<Breadcrumb extends ScrubbableBreadcrumb>(
  breadcrumb: Breadcrumb
): Breadcrumb | null {
  if (breadcrumb.category === "console") {
    return null;
  }
  const target: ScrubbableBreadcrumb = breadcrumb;
  if (target.message !== undefined) {
    target.message = scrubText(target.message);
  }
  if (target.data !== undefined) {
    target.data = scrubRecord({ record: target.data, depth: 1 });
  }

  return breadcrumb;
}

/**
 * The `beforeSend` of every app. Scrubs the event in place and returns it: the request keeps its
 * method and path, with the username redacted and no query; the transaction, the messages and each
 * exception's value are scrubbed (`scrubText`); stack frames lose their variables and their file
 * names keep the path alone, the username redacted, as the request's URL does; extras, tags and
 * contexts lose their username and IP hash fields and have every string scrubbed; the user is
 * dropped; breadcrumbs pass `scrubBreadcrumb` again.
 */
export function scrubEvent<Event extends ScrubbableEvent>(event: Event): Event {
  const target: ScrubbableEvent = event;
  if (target.request !== undefined) {
    target.request = scrubRequest(target.request);
  }
  if (target.transaction !== undefined) {
    target.transaction = scrubText(target.transaction);
  }
  if (target.message !== undefined) {
    target.message = scrubText(target.message);
  }
  if (target.logentry !== undefined) {
    target.logentry = scrubLogEntry(target.logentry);
  }
  for (const exception of target.exception?.values ?? []) {
    scrubException(exception);
  }
  if (target.extra !== undefined) {
    target.extra = scrubRecord({ record: target.extra, depth: 1 });
  }
  if (target.tags !== undefined) {
    target.tags = scrubRecord({ record: target.tags, depth: 1 });
  }
  if (target.contexts !== undefined) {
    target.contexts = scrubContexts(target.contexts);
  }
  delete target.user;
  if (target.breadcrumbs !== undefined) {
    target.breadcrumbs = target.breadcrumbs.flatMap((breadcrumb) => {
      const scrubbed = scrubBreadcrumb(breadcrumb);
      return scrubbed === null ? [] : [scrubbed];
    });
  }

  return event;
}
