// A stand-in for Sentry's ingest on this machine, for the tests of each app that start the real SDK
// (the web server, the browser's tunnel, both workers), and for no production code: it takes
// every envelope POSTed to `/api/<project>/envelope/`, answers 200 as Sentry does, and keeps each
// one as it arrived, its raw text and request headers included, so a test can look for anything
// that should not have left. `GET /received` lists them as JSON, for apps/web's e2e suite, whose stub
// runs in the server script's process. Nothing is sent off this machine.
import { createServer, type IncomingHttpHeaders, type Server } from "node:http";
import { gunzipSync } from "node:zlib";

/** One envelope as the stub received it. */
export interface ReceivedEnvelope {
  /** The request path, such as `/api/1/envelope/`. */
  path: string;
  headers: IncomingHttpHeaders;
  /** The whole body, decompressed, every line as sent. */
  text: string;
  /** Each line parsed as JSON: the envelope header, then each item's header and payload. */
  lines: unknown[];
}

/** The running stub. */
export interface SentryIngestStub {
  /** A DSN that points the SDK at this stub, for project 1. */
  dsn: string;
  /** Every envelope received so far, in order. */
  envelopes: () => ReceivedEnvelope[];
  /** Resolves once `count` envelopes have arrived, or rejects after `timeoutMs`. */
  waitForEnvelopes: (options: {
    count: number;
    timeoutMs: number;
  }) => Promise<ReceivedEnvelope[]>;
  close: () => Promise<void>;
}

/** The public key the stub's DSN carries: word characters only, as the SDK requires. The stub accepts any. */
export const STUB_PUBLIC_KEY = "e2epublickey";

/** Where the stub lists what it received. */
export const RECEIVED_PATH = "/received";

function parseLines(text: string): unknown[] {
  return text
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line): unknown => JSON.parse(line));
}

function bodyText({
  body,
  headers,
}: {
  body: Buffer;
  headers: IncomingHttpHeaders;
}): string {
  if (headers["content-encoding"] === "gzip") {
    return gunzipSync(body).toString("utf8");
  }

  return body.toString("utf8");
}

/** Starts the stub on `port` of localhost; 0 picks a free port. */
export async function startSentryIngestStub({
  port,
}: {
  port: number;
}): Promise<SentryIngestStub> {
  const received: ReceivedEnvelope[] = [];
  const waiters = new Set<() => void>();

  const server: Server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => {
      chunks.push(chunk);
    });
    request.on("end", () => {
      const path = request.url ?? "";
      if (request.method === "GET" && path === RECEIVED_PATH) {
        response
          .writeHead(200, { "content-type": "application/json" })
          .end(JSON.stringify(received));
        return;
      }
      if (request.method !== "POST" || !/^\/api\/\d+\/envelope\/?/.test(path)) {
        response.writeHead(404).end();
        return;
      }
      const text = bodyText({
        body: Buffer.concat(chunks),
        headers: request.headers,
      });
      received.push({
        path,
        headers: request.headers,
        text,
        lines: parseLines(text),
      });
      response.writeHead(200, { "content-type": "application/json" }).end("{}");
      for (const waiter of waiters) {
        waiter();
      }
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "localhost", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The Sentry ingest stub has no port");
  }

  return {
    dsn: `http://${STUB_PUBLIC_KEY}@localhost:${address.port}/1`,
    envelopes: () => [...received],
    waitForEnvelopes: ({ count, timeoutMs }) =>
      new Promise((resolve, reject) => {
        const check = () => {
          if (received.length >= count) {
            waiters.delete(check);
            clearTimeout(timer);
            resolve([...received]);
          }
        };
        const timer = setTimeout(() => {
          waiters.delete(check);
          reject(
            new Error(
              `The Sentry ingest stub received ${received.length} of ${count} envelopes in ${timeoutMs} ms`
            )
          );
        }, timeoutMs);
        waiters.add(check);
        check();
      }),
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}
