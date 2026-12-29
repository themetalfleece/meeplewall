import type { BrowserContext, Page } from "@playwright/test";
import {
  BOX_VIEW_STORAGE_KEY,
  CONTEXT_LOST_LINE,
  COVER_FAILED_LINE,
  COVER_POLL_INTERVAL_MS,
  LOAD_FAILED_LINE,
  NO_WEBGL_LINE,
  SHOW_FLAT_LABEL,
  SLOW_DEVICE_LINE,
  TRY_3D_LABEL,
} from "../src/components/GameBoxViewer/GameBoxViewer.constants";
import { routes } from "../src/lib/navigation/route-params";
import {
  expect as browserExpect,
  expectFocusKept,
  storeCover,
  storeGame,
  test,
  waitForHydratedEffects,
} from "./browser";
import { INTERNAL_REVALIDATE_SECRET, SEED_GAME } from "./fixtures";

// The game page's box in a browser against the standalone build: the switch between the 3D box
// and the flat cover, and each fallback to the flat cover, with where focus goes. Chromium draws
// WebGL here in software (SwiftShader), which the device check finds too slow, so a visit with no
// choice stored opens flat and the visitor's choice of 3D is what draws it.

// three.js loads and draws its first frame in software, which takes a few seconds.
const expect = browserExpect.configure({ timeout: 20_000 });

const gamePath = routes.game({ bggId: SEED_GAME.bggId, name: "CATAN" });

/** The game this file stores with a cover, plus the repeat, clear of the seed's and other files' ids. */
const COVER_GAME_ID = 97_000_000;

/** Every context the page could ask WebGL of. */
const WEBGL_CONTEXTS = '["webgl", "webgl2", "experimental-webgl"]';

/**
 * Stores the visitor's choice of `mode` before the page's first load, as an earlier visit's
 * press of the switch would; a choice stored since is left alone.
 */
async function chooseBeforeVisit(
  context: BrowserContext,
  mode: "3d" | "2d"
): Promise<void> {
  await context.addInitScript({
    content: `if (localStorage.getItem(${JSON.stringify(BOX_VIEW_STORAGE_KEY)}) === null) {
  localStorage.setItem(${JSON.stringify(BOX_VIEW_STORAGE_KEY)}, ${JSON.stringify(JSON.stringify({ mode, by: "visitor" }))});
}`,
  });
}

/**
 * Makes the browser refuse WebGL from the call after the `allowed`th: 0 for a browser with none,
 * 1 for one whose device check passes but whose renderer cannot start it.
 */
async function refuseWebgl(
  context: BrowserContext,
  allowed: number
): Promise<void> {
  await context.addInitScript({
    content: `(() => {
  const getContext = HTMLCanvasElement.prototype.getContext;
  let calls = 0;
  HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
    if (${WEBGL_CONTEXTS}.includes(type)) {
      calls += 1;
      if (calls > ${allowed}) {
        return null;
      }
    }
    return getContext.call(this, type, ...rest);
  };
})();`,
  });
}

function switchOf(page: Page, label: string) {
  return page.getByRole("button", { name: label, exact: true });
}

function canvasOf(page: Page) {
  return page.locator("[data-box-stage] canvas");
}

/** Opens the game's page and waits for it to hydrate. */
async function openGame(page: Page): Promise<void> {
  await page.goto(gamePath);
  await waitForHydratedEffects(
    page.getByRole("main").getByRole("heading", { level: 1 })
  );
}

/** Opens the game's page with 3D chosen, and waits until the 3D box shows. */
async function openGameIn3d(
  page: Page,
  context: BrowserContext
): Promise<void> {
  await chooseBeforeVisit(context, "3d");
  await openGame(page);
  await expect(switchOf(page, SHOW_FLAT_LABEL)).toBeVisible();
}

test("opens flat on a device the check finds slow, saying why, and keeps focus on the switch through Try 3D until the 3D box shows", async ({
  page,
}) => {
  await openGame(page);
  await expect(page.getByText(SLOW_DEVICE_LINE)).toBeVisible();
  await expect(canvasOf(page)).toHaveCount(0);

  const button = switchOf(page, TRY_3D_LABEL);
  await button.focus();
  await button.press("Enter");

  await expectFocusKept(page, "Try 3D");
  await expect(switchOf(page, SHOW_FLAT_LABEL)).toBeFocused();
  await expect(canvasOf(page)).toBeVisible();
});

test("keeps focus on the switch through Show flat cover, and opens flat on the next visit", async ({
  page,
  context,
}) => {
  await openGameIn3d(page, context);
  const button = switchOf(page, SHOW_FLAT_LABEL);
  await button.focus();

  await button.press("Enter");

  await expectFocusKept(page, "Show flat cover");
  await expect(switchOf(page, TRY_3D_LABEL)).toBeFocused();
  await expect(canvasOf(page)).toHaveCount(0);

  await openGame(page);
  await expect(switchOf(page, TRY_3D_LABEL)).toBeVisible();
  await expect(canvasOf(page)).toHaveCount(0);
});

test("leaves the 3D box's canvas square, since rounding it draws a dark arc in each corner, and rings its square on keyboard focus", async ({
  page,
  context,
}) => {
  await openGameIn3d(page, context);
  const canvas = canvasOf(page);
  // The stage's own outline, there for forced colours, is 1 px and transparent.
  function isRinged() {
    return canvas.evaluate((element) => {
      const square = element.closest("[data-box-stage]");
      const rings = [
        ...(square?.querySelectorAll("*") ?? []),
        ...(square === null ? [] : [square]),
      ].map((part) => getComputedStyle(part, "::after").outline);

      return rings.some((ring) => ring.includes("solid 2px"));
    });
  }
  await expect(canvas).toHaveCSS("border-radius", "0px");
  expect(await isRinged()).toBe(false);

  // Shift and Tab back from the switch, the way a keyboard reaches the box.
  await switchOf(page, SHOW_FLAT_LABEL).focus();
  await page.keyboard.press("Shift+Tab");

  await expect(canvas).toBeFocused();
  expect(await isRinged()).toBe(true);
});

test("moves focus to the switch and says why when the focused 3D box loses its WebGL context, and draws it again on Try 3D", async ({
  page,
  context,
}) => {
  await openGameIn3d(page, context);
  const canvas = canvasOf(page);
  await canvas.focus();

  await canvas.evaluate((element) => {
    if (!(element instanceof HTMLCanvasElement)) {
      throw new Error("The 3D box is not a canvas");
    }
    element
      .getContext("webgl2")
      ?.getExtension("WEBGL_lose_context")
      ?.loseContext();
  });

  const button = switchOf(page, TRY_3D_LABEL);
  await expect(button).toBeFocused();
  await expect(
    page.getByRole("status").filter({ hasText: CONTEXT_LOST_LINE })
  ).toHaveCount(1);
  await expectFocusKept(page, "the lost context");

  await button.press("Enter");

  await expectFocusKept(page, "Try 3D after the lost context");
  await expect(switchOf(page, SHOW_FLAT_LABEL)).toBeFocused();
  await expect(canvasOf(page)).toBeVisible();
});

test("shows the flat cover with no switch where the browser has no WebGL, even with 3D chosen", async ({
  page,
  context,
}) => {
  await refuseWebgl(context, 0);
  await chooseBeforeVisit(context, "3d");

  await openGame(page);

  await expect(page.getByText(NO_WEBGL_LINE)).toBeVisible();
  await expect(switchOf(page, TRY_3D_LABEL)).toHaveCount(0);
  await expect(switchOf(page, SHOW_FLAT_LABEL)).toHaveCount(0);
  await expect(canvasOf(page)).toHaveCount(0);
});

test("falls back to the flat cover when the renderer cannot start WebGL, and keeps focus on the switch when Try 3D finds it still cannot", async ({
  page,
  context,
}) => {
  await refuseWebgl(context, 1);
  await chooseBeforeVisit(context, "3d");

  await openGame(page);

  await expect(page.getByText(CONTEXT_LOST_LINE)).toBeVisible();
  const button = switchOf(page, TRY_3D_LABEL);
  await button.focus();

  await button.press("Enter");

  await expectFocusKept(page, "Try 3D without WebGL");
  await expect(
    page.getByRole("status").filter({ hasText: CONTEXT_LOST_LINE })
  ).toHaveCount(1);
  await expect(switchOf(page, TRY_3D_LABEL)).toBeFocused();
});

test.describe("with no service worker", () => {
  // A request the service worker makes for the page, a chunk or a cover, never reaches the
  // page's routes.
  test.use({ serviceWorkers: "block" });

  test("moves focus to the switch and announces why when the cover a refresh brings cannot load in the 3D box that had focus", async ({
    page,
    context,
    request,
    seededDatabase,
  }, testInfo) => {
    const bggId = COVER_GAME_ID + testInfo.repeatEachIndex;
    const name = "E2E Cover Game";
    const sourceUrl = `http://localhost:9000/e2e-source/${bggId}.jpg`;
    const storageKey = `covers/e2e-${bggId}.webp`;
    await storeGame(seededDatabase, { bggId, name, imageUrlRaw: sourceUrl });
    await page.route(
      (url) => url.pathname.endsWith(storageKey),
      (route) => route.abort()
    );
    await chooseBeforeVisit(context, "3d");
    await page.goto(routes.game({ bggId, name }));
    // The placeholder stands in as the front while the cover is processed, so the box shows.
    await expect(switchOf(page, SHOW_FLAT_LABEL)).toBeVisible();
    await canvasOf(page).focus();

    await storeCover(seededDatabase, { bggId, sourceUrl, storageKey });
    const revalidated = await request.post("/api/internal/revalidate", {
      headers: { authorization: `Bearer ${INTERNAL_REVALIDATE_SECRET}` },
      data: { bggGameId: bggId },
    });
    expect(revalidated.status()).toBe(200);

    // The cover's stream or the page's own check finds it, then the 3D box tries it.
    await expect(
      page.getByRole("status").filter({ hasText: COVER_FAILED_LINE })
    ).toHaveCount(1, { timeout: COVER_POLL_INTERVAL_MS + 20_000 });
    await expect(switchOf(page, TRY_3D_LABEL)).toBeFocused();
    await expectFocusKept(page, "the cover that failed in 3D");
  });

  test("says 3D could not load when its code does not arrive, keeping focus on the switch, and loads it on the next Try 3D", async ({
    page,
  }) => {
    await openGame(page);
    await page.waitForLoadState("networkidle");
    const chunks = /\/_next\/static\/chunks\//;
    await page.route(chunks, (route) => route.abort());
    const button = switchOf(page, TRY_3D_LABEL);
    await button.focus();

    await button.press("Enter");

    await expect(
      page.getByRole("status").filter({ hasText: LOAD_FAILED_LINE })
    ).toHaveCount(1);
    await expectFocusKept(page, "Try 3D with its code refused");
    await expect(switchOf(page, TRY_3D_LABEL)).toBeFocused();

    await page.unroute(chunks);
    await button.press("Enter");

    await expectFocusKept(page, "Try 3D once its code arrives");
    await expect(switchOf(page, SHOW_FLAT_LABEL)).toBeFocused();
    await expect(canvasOf(page)).toBeVisible();
  });
});

test("keeps focus on the page, on the switch, when another tab chooses the flat cover while the 3D box has it", async ({
  page,
  context,
}) => {
  await openGameIn3d(page, context);
  const canvas = canvasOf(page);
  await canvas.focus();
  const otherTab = await context.newPage();
  await otherTab.goto(routes.about());

  await otherTab.evaluate(
    ({ key, value }) => {
      localStorage.setItem(key, value);
    },
    {
      key: BOX_VIEW_STORAGE_KEY,
      value: JSON.stringify({ mode: "2d", by: "visitor" }),
    }
  );

  await expect(canvasOf(page)).toHaveCount(0);
  await expectFocusKept(page, "the other tab's choice");
  await expect(switchOf(page, TRY_3D_LABEL)).toBeFocused();
});
