// A stand-in for a self-hosted Umami on this machine, for the page views suite and nothing else:
// it serves a tracker script at `/script.js` and takes what that script POSTs to `/api/send`,
// answering cross-origin requests as Umami does (`Access-Control-Allow-Origin: *`). The script
// does what Umami's tracker does for a page view the page sends itself: `umami.track(build)`
// fills in the website, host, screen, language, title, address and referrer (an address on the
// page's own origin as a bare path), passes them to `build`, and POSTs `{ type, payload }` as JSON
// with no credentials. Umami's own checks (Do Not Track, the pinned host, bots) are not copied:
// they are Umami's, checked against its source (`.agents/skills/vendor-umami/SKILL.md`).
import { createServer, type IncomingHttpHeaders } from "node:http";
import type { AddressInfo } from "node:net";

/** One POST to `/api/send` as the stub received it. */
export interface ReceivedSend {
  headers: IncomingHttpHeaders;
  body: unknown;
}

/** The running stub. */
export interface UmamiStub {
  /** The tracker's address, for `NEXT_PUBLIC_UMAMI_SCRIPT_URL`. */
  scriptUrl: string;
  origin: string;
  /** Every POST to `/api/send` so far, in order. */
  sends: () => ReceivedSend[];
  close: () => Promise<void>;
}

const TRACKER_SCRIPT = `(() => {
  const script = document.currentScript;
  const website = script.getAttribute("data-website-id");
  const endpoint = new URL("/api/send", script.src).href;
  const origin = window.location.origin;
  const referrer = document.referrer.startsWith(origin + "/")
    ? document.referrer.slice(origin.length)
    : document.referrer;
  const payload = () => ({
    website,
    hostname: window.location.hostname,
    screen: window.screen.width + "x" + window.screen.height,
    language: navigator.language,
    title: document.title,
    url: window.location.href,
    referrer,
  });
  window.umami = {
    track(build) {
      const body = { type: "event", payload: build(payload()) };
      return fetch(endpoint, {
        method: "POST",
        keepalive: true,
        credentials: "omit",
        headers: { "Content-Type": "application/json", "x-umami-website-id": website },
        body: JSON.stringify(body),
      }).then(() => undefined, () => undefined);
    },
  };
})();`;

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

/** Starts the stub on a free port on localhost. */
export async function startUmamiStub(): Promise<UmamiStub> {
  const sends: ReceivedSend[] = [];
  const server = createServer((request, response) => {
    if (request.method === "OPTIONS") {
      response.writeHead(204, CORS_HEADERS).end();
      return;
    }
    if (request.method === "GET" && request.url === "/script.js") {
      response
        .writeHead(200, {
          ...CORS_HEADERS,
          "Content-Type": "text/javascript",
        })
        .end(TRACKER_SCRIPT);
      return;
    }
    if (request.method === "POST" && request.url === "/api/send") {
      const chunks: Buffer[] = [];
      request.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
      });
      request.on("end", () => {
        const body: unknown = JSON.parse(
          Buffer.concat(chunks).toString("utf8")
        );
        sends.push({ headers: request.headers, body });
        response
          .writeHead(200, {
            ...CORS_HEADERS,
            "Content-Type": "application/json",
          })
          .end("{}");
      });
      return;
    }
    response.writeHead(404, CORS_HEADERS).end();
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "localhost", resolve);
  });
  const address = server.address();
  if (address === null || typeof address === "string") {
    throw new Error("The Umami stub has no port");
  }
  const { port }: AddressInfo = address;
  const origin = `http://localhost:${port}`;

  return {
    scriptUrl: `${origin}/script.js`,
    origin,
    sends: () => [...sends],
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => {
          resolve();
        });
      }),
  };
}
