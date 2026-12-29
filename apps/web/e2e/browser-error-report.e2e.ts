import type { BrowserContext, Page } from "@playwright/test";
import { z } from "zod";
import { SITE_ERROR_TITLE } from "../src/components/ErrorPage/ErrorPage.constants";
import { ERROR_REPORT_TUNNEL_PATH } from "../src/lib/errors/error-report-tunnel";
import { routes } from "../src/lib/navigation/route-params";
import { expect, test } from "./browser";
import {
  REPORTING_ORIGIN,
  SEED_GAME,
  SEED_USERNAME,
  SEEDED_ORIGIN,
  SENTRY_INGEST_ORIGIN,
  STUB_SENTRY_DSN,
} from "./fixtures";

// The browser's error reporting against the standalone build, in a real page: a client failure
// the page logs through `logError` reaches the stub Sentry ingest through the reporting server's
// tunnel, scrubbed of the visitor, and without a DSN the SDK is never fetched. Nothing calls
// Sentry.
//
// The build was given no DSN, as the suite's builds never are (`serve-standalone.ts` refuses one),
// so the page is handed the stub's the way Next hands the browser a variable it did not inline:
// through `process.env`, which Next's browser polyfill takes from `globalThis.process` when one is
// there. The reporting server's database is down, so its pages are fetched from the seeded server,
// whose build is the same; only the tunnel is the reporting server's own.

const COOKIE_VALUE = "e2e-browser-cookie-value";

/** Thrown by the page's media queries, naming the visitor in a path and a query. */
const FORCED_FAILURE = `Forced e2e failure on /u/${SEED_USERNAME}/g/13?username=${SEED_USERNAME}`;

/** Text only the Sentry SDK's own chunk holds: the name it reports itself under. */
const SDK_CHUNK_MARKER = "sentry.javascript.";

const collectionGamePath = routes.collectionGame({
  username: SEED_USERNAME,
  bggId: SEED_GAME.bggId,
  name: "CATAN",
});

const receivedSchema = z.array(
  z.object({
    headers: z.record(z.string(), z.unknown()),
    text: z.string(),
  })
);

type Received = z.infer<typeof receivedSchema>;

async function receivedEnvelopes(): Promise<Received> {
  const response = await fetch(`${SENTRY_INGEST_ORIGIN}/received`);

  return receivedSchema.parse(await response.json());
}

/** The envelopes the stub has received that hold the forced failure. */
async function forcedFailureEnvelopes(): Promise<Received> {
  return (await receivedEnvelopes()).filter((envelope) =>
    envelope.text.includes("Forced e2e failure")
  );
}

/**
 * Makes every media query the page asks throw, so the collection's game pane fails in the
 * browser, which its error page logs through `logError` with no digest.
 */
async function failMediaQueries(context: BrowserContext): Promise<void> {
  await context.addInitScript({
    content: `window.matchMedia = () => {
  throw new Error(${JSON.stringify(FORCED_FAILURE)});
};`,
  });
}

/** Records the scripts the page fetched that hold the SDK, and every request to the tunnel. */
function watchRequests(page: Page): {
  sdkScripts: string[];
  tunnelStatuses: number[];
} {
  const sdkScripts: string[] = [];
  const tunnelStatuses: number[] = [];
  page.on("response", async (response) => {
    const url = new URL(response.url());
    if (url.pathname === ERROR_REPORT_TUNNEL_PATH) {
      tunnelStatuses.push(response.status());
      return;
    }
    if (response.request().resourceType() !== "script") {
      return;
    }
    const body = await response.text().catch(() => "");
    if (body.includes(SDK_CHUNK_MARKER)) {
      sdkScripts.push(url.pathname);
    }
  });
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === ERROR_REPORT_TUNNEL_PATH) {
      tunnelStatuses.push(0);
    }
  });

  return { sdkScripts, tunnelStatuses };
}

/** What the page and Sentry could have stored in the browser, by name. */
async function storedNames(
  page: Page
): Promise<{ local: string[]; session: string[]; databases: string[] }> {
  return page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    databases: (await indexedDB.databases()).map(
      (database) => database.name ?? ""
    ),
  }));
}

test.describe("the browser reporting through the tunnel", () => {
  // A request the service worker made would pass by the routes below.
  test.use({ serviceWorkers: "block" });

  test("sends a page's logged failure to the stub through the tunnel, scrubbed of the visitor, writing nothing to the browser", async ({
    page,
    context,
    visitorIp,
  }) => {
    await context.addCookies([
      { name: "e2e-visitor", value: COOKIE_VALUE, url: REPORTING_ORIGIN },
    ]);
    await context.addInitScript({
      content: `globalThis.process = { env: { NEXT_PUBLIC_SENTRY_DSN: ${JSON.stringify(STUB_SENTRY_DSN)} } };`,
    });
    await failMediaQueries(context);
    await context.route(
      (url) =>
        url.origin === REPORTING_ORIGIN &&
        url.pathname !== ERROR_REPORT_TUNNEL_PATH,
      async (route) => {
        const url = new URL(route.request().url());
        const response = await route.fetch({
          url: `${SEEDED_ORIGIN}${url.pathname}${url.search}`,
        });
        await route.fulfill({ response });
      }
    );
    const watched = watchRequests(page);
    const before = (await forcedFailureEnvelopes()).length;

    await page.goto(`${REPORTING_ORIGIN}${collectionGamePath}`);
    await expect(
      page.getByRole("heading", { name: SITE_ERROR_TITLE }).first()
    ).toBeVisible();

    await expect
      .poll(async () => (await forcedFailureEnvelopes()).length - before, {
        timeout: 15_000,
      })
      .toBe(1);
    const [envelope] = (await forcedFailureEnvelopes()).slice(before);
    const text = envelope?.text ?? "";
    expect(text).toContain('"logMessage":"Page failed to render"');
    expect(text).toContain(`"url":"${REPORTING_ORIGIN}/u/:uId/g/`);
    expect(text).toContain("/u/:uId/g/13?username=[Filtered]");
    expect(text).not.toContain(SEED_USERNAME);
    expect(text).not.toContain(visitorIp);
    expect(text).not.toContain(COOKIE_VALUE);
    expect(text).not.toContain("ip_address");
    const sentHeaders = JSON.stringify(envelope?.headers);
    expect(sentHeaders).not.toContain(visitorIp);
    expect(sentHeaders).not.toContain(COOKIE_VALUE);
    expect(sentHeaders).not.toContain(SEED_USERNAME);
    // The tunnel answers 411 to a body of unknown length: the SDK's POST carries one.
    // It answers the page only after the stub has the report.
    await expect
      .poll(() => watched.tunnelStatuses.filter((status) => status !== 0))
      .toEqual([200]);
    expect(watched.sdkScripts).toHaveLength(1);

    expect(
      (await context.cookies()).map((cookie) => cookie.name).sort()
    ).toEqual(["e2e-visitor"]);
    const stored = await storedNames(page);
    for (const name of [
      ...stored.local,
      ...stored.session,
      ...stored.databases,
    ]) {
      expect(name).not.toMatch(/sentry/i);
    }
    expect(stored.databases).toEqual([]);
  });

  test("with no DSN fetches no part of the SDK and sends nothing to the tunnel", async ({
    page,
    context,
  }) => {
    await failMediaQueries(context);
    const watched = watchRequests(page);

    await page.goto(`${SEEDED_ORIGIN}${collectionGamePath}`);
    await expect(
      page.getByRole("heading", { name: SITE_ERROR_TITLE }).first()
    ).toBeVisible();
    await page.waitForLoadState("networkidle");
    // The SDK would load once the page has loaded and the browser is idle.
    await page.evaluate(
      () =>
        new Promise((resolve) => {
          requestIdleCallback(resolve, { timeout: 5000 });
        })
    );
    await page.waitForLoadState("networkidle");

    expect(watched.sdkScripts).toEqual([]);
    expect(watched.tunnelStatuses).toEqual([]);
  });
});
