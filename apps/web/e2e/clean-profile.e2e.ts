import { randomUUID } from "node:crypto";
import type { BrowserContext, Page } from "@playwright/test";
import { z } from "zod";
import { NOT_FOUND_ROUTE } from "../src/components/Analytics/PageViewTracker.constants";
import { COLLECTION_3D_STORAGE_KEY } from "../src/components/CollectionViews/CollectionViews.constants";
import { BOX_VIEW_STORAGE_KEY } from "../src/components/GameBoxViewer/GameBoxViewer.constants";
import { ERROR_REPORT_TUNNEL_PATH } from "../src/lib/errors/error-report-tunnel";
import { routes } from "../src/lib/navigation/route-params";
import { expect, test, watchHydrationErrors } from "./browser";
import {
  SEED_GAME,
  SEED_USERNAME,
  SEEDED_ORIGIN,
  STUB_SENTRY_DSN,
} from "./fixtures";
import { startUmamiStub, type UmamiStub } from "./umami-stub";

// What a first-time visitor's browser keeps and asks for, with page views and error reporting
// both on: a clean profile opens the home page, a game, a collection and a not-found page, and
// the suite lists the cookies, the storage and every request. No cookie is set, nothing is stored
// but the service worker's offline copy and the box views' memo of a device too slow for 3D, and
// every request goes to the site or to the tracker's host. Umami is the stand-in of
// `umami-stub.ts`, Sentry the stub DSN; nothing calls either.
//
// The build was given neither, as the suite's builds never are, so each page is handed both the
// way Next hands the browser a variable it did not inline: through `process.env`, which Next's
// browser polyfill takes from `globalThis.process` when one is there.

/**
 * The local storage keys the site writes with no choice of the visitor's: that this device looked
 * too slow to draw 3D, on a game page and in a collection. The privacy page names both.
 */
const DEVICE_MEMO_KEYS = [BOX_VIEW_STORAGE_KEY, COLLECTION_3D_STORAGE_KEY];

/** The service worker's caches (`public/sw.js`): the offline copy the privacy page names. */
const OFFLINE_CACHES = ["meeplewall-assets-v1", "meeplewall-pages-v1"];

/** Text only the Sentry SDK's own chunk holds: the name it reports itself under. */
const SDK_CHUNK_MARKER = "sentry.javascript.";

const sendSchema = z.object({
  type: z.literal("event"),
  payload: z.looseObject({ website: z.string(), url: z.string() }),
});

let stub: UmamiStub;

test.beforeAll(async () => {
  stub = await startUmamiStub();
});

test.afterAll(async () => {
  await stub.close();
});

/** Hands every page of `context` the stub tracker, under a website id of its own, and the stub DSN. */
async function configureMeasurement(context: BrowserContext): Promise<string> {
  const websiteId = randomUUID();
  const environment = {
    NEXT_PUBLIC_UMAMI_SCRIPT_URL: stub.scriptUrl,
    NEXT_PUBLIC_UMAMI_WEBSITE_ID: websiteId,
    NEXT_PUBLIC_SENTRY_DSN: STUB_SENTRY_DSN,
  };
  await context.addInitScript({
    content: `globalThis.process = { env: ${JSON.stringify(environment)} };`,
  });

  return websiteId;
}

function pathsOf(websiteId: string): string[] {
  return stub
    .sends()
    .map((send) => sendSchema.parse(send.body).payload)
    .filter((payload) => payload.website === websiteId)
    .map((payload) => payload.url);
}

/**
 * Every http request the context makes, its pages' and its service worker's alike, as
 * `<origin><path>`, and the paths of the scripts that held the Sentry SDK.
 */
function watchRequests(context: BrowserContext): {
  requested: string[];
  sdkScripts: string[];
} {
  const requested: string[] = [];
  const sdkScripts: string[] = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol === "http:" || url.protocol === "https:") {
      requested.push(`${url.origin}${url.pathname}`);
    }
  });
  context.on("response", async (response) => {
    if (response.request().resourceType() !== "script") {
      return;
    }
    const body = await response.text().catch(() => "");
    if (body.includes(SDK_CHUNK_MARKER)) {
      sdkScripts.push(new URL(response.url()).pathname);
    }
  });

  return { requested, sdkScripts };
}

/** Waits until the page has loaded, its browser has been idle once and the network is quiet. */
async function settle(page: Page): Promise<void> {
  await page.waitForLoadState("networkidle");
  // The Sentry SDK loads once the page has loaded and the browser is idle.
  await page.evaluate(
    () =>
      new Promise((resolve) => {
        requestIdleCallback(resolve, { timeout: 5000 });
      })
  );
  await page.waitForLoadState("networkidle");
}

/** Everything the site's origin could have stored in the browser, by name. */
async function storedNames(page: Page): Promise<{
  local: string[];
  session: string[];
  databases: string[];
  caches: string[];
}> {
  return page.evaluate(async () => ({
    local: Object.keys(localStorage),
    session: Object.keys(sessionStorage),
    databases: (await indexedDB.databases()).map(
      (database) => database.name ?? ""
    ),
    caches: (await caches.keys()).sort(),
  }));
}

const gamePath = routes.game({ bggId: SEED_GAME.bggId, name: "CATAN" });
const collectionPath = routes.collection(SEED_USERNAME);
const notFoundPath = "/no-such-page/typed-by-a-visitor";

test.describe("a clean profile with page views and error reporting on", () => {
  test("sets no cookie, stores only the offline copy and the too-slow memos, and requests only the site and the tracker's host, on the home page, a game, a collection and a not-found page", async ({
    page,
    context,
  }) => {
    const hydrationErrors = watchHydrationErrors(page);
    const websiteId = await configureMeasurement(context);
    const watched = watchRequests(context);

    for (const path of ["/", gamePath, collectionPath, notFoundPath]) {
      await page.goto(path);
      await settle(page);
    }

    await expect
      .poll(() => pathsOf(websiteId))
      .toEqual(["/", gamePath, collectionPath, NOT_FOUND_ROUTE]);
    // Error reporting was on: the SDK's chunk loaded, from the site itself.
    expect(watched.sdkScripts.length).toBeGreaterThan(0);
    expect(await context.cookies()).toEqual([]);
    const stored = await storedNames(page);
    // A browser that draws 3D too slowly, as a headless one does, has the box views remember it.
    for (const name of stored.local) {
      expect(DEVICE_MEMO_KEYS).toContain(name);
    }
    expect(stored).toEqual({
      local: stored.local,
      session: [],
      databases: [],
      caches: OFFLINE_CACHES,
    });
    const origins = new Set(
      watched.requested.map((requested) => new URL(requested).origin)
    );
    expect([...origins].sort()).toEqual([SEEDED_ORIGIN, stub.origin].sort());
    const trackerRequests = watched.requested.filter((requested) =>
      requested.startsWith(stub.origin)
    );
    expect(new Set(trackerRequests)).toEqual(
      new Set([`${stub.origin}/script.js`, `${stub.origin}/api/send`])
    );
    // Nothing failed, so nothing was reported.
    expect(
      watched.requested.filter(
        (requested) => new URL(requested).pathname === ERROR_REPORT_TUNNEL_PATH
      )
    ).toEqual([]);
    expect(JSON.stringify(stub.sends())).not.toContain("typed-by-a-visitor");
    expect(hydrationErrors).toEqual([]);
  });
});
