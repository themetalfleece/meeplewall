import AxeBuilder from "@axe-core/playwright";
import type { Page } from "@playwright/test";
import {
  BOX_VIEW_STORAGE_KEY,
  SHOW_FLAT_LABEL,
} from "../src/components/GameBoxViewer/GameBoxViewer.constants";
import { routes } from "../src/lib/navigation/route-params";
import { expect, test, waitForHydratedEffects } from "./browser";
import { inspectPage } from "./coverage-inspect";
import { LOADING_STATES, openState, PAGE_STATES } from "./coverage-pages";
import { SEED_GAME } from "./fixtures";

// Every kind of page and state against axe's WCAG 2.2 AA rules, in both colour schemes, and what
// axe does not ask: one top heading, headings that never skip a level, one of each landmark, and
// controls of at least 24 px or spaced as WCAG 2.5.8 allows. An axe pass is a floor: it cannot
// tell whether a name or a message makes sense.

// The page's requests go to the test's own stand-ins, never through the service worker.
test.use({ serviceWorkers: "block" });

const WCAG_22_AA_TAGS = [
  "wcag2a",
  "wcag2aa",
  "wcag21a",
  "wcag21aa",
  "wcag22aa",
];

const PHONE = { width: 375, height: 667 };
const DESKTOP = { width: 1280, height: 800 };

/** Each broken rule as a line naming it, the element and what axe says is wrong. */
async function axeViolationsOf(page: Page): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(WCAG_22_AA_TAGS)
    .analyze();

  return violations.flatMap(({ id, nodes }) =>
    nodes.map(
      ({ target, failureSummary }) =>
        `${id} on ${target.join(" ")}: ${failureSummary}`
    )
  );
}

function levelOf(heading: string): number {
  return Number(heading.slice(1, 2));
}

for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`in the ${colorScheme} scheme`, () => {
    test.use({ colorScheme });

    for (const state of PAGE_STATES) {
      test(`breaks no WCAG 2.2 AA rule on ${state.name}`, async ({ page }) => {
        await openState(page, state);

        expect(await axeViolationsOf(page)).toEqual([]);
      });
    }

    for (const state of LOADING_STATES) {
      test(`breaks no WCAG 2.2 AA rule on ${state.name}`, async ({ page }) => {
        await openState(page, state);

        expect(await axeViolationsOf(page)).toEqual([]);
      });
    }

    test("breaks no WCAG 2.2 AA rule on a game page with its 3D box and turn buttons", async ({
      page,
    }) => {
      await page.addInitScript((key) => {
        localStorage.setItem(
          key,
          JSON.stringify({ mode: "3d", by: "visitor" })
        );
      }, BOX_VIEW_STORAGE_KEY);
      await page.goto(
        routes.game({ bggId: SEED_GAME.bggId, name: SEED_GAME.slug })
      );
      // three.js loads and draws its first frame in software, which takes a few seconds.
      await expect(
        page.getByRole("button", { name: SHOW_FLAT_LABEL, exact: true })
      ).toBeVisible({ timeout: 20_000 });

      expect(await axeViolationsOf(page)).toEqual([]);
    });
  });
}

test("says a collection's name as its game closes, once", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto(`${routes.collection("seed-user")}?view=column`);
  await page
    .locator("#collection-view")
    .getByRole("link", { name: "CATAN", exact: true })
    .click();
  await expect(page).toHaveTitle(/^CATAN/);
  await page.keyboard.press("Escape");

  await expect(pageAnnouncer(page)).toHaveText(/^seed-user's collection/);
  await expect(page).toHaveTitle(/^seed-user's collection/);
  await expectRouterSilent(page);
});

test("says a game's name as one game's own page follows another's, never the one left", async ({
  page,
}) => {
  await page.goto("/g/926-catan-cities-knights");
  const link = page.getByRole("main").getByRole("link", { name: /^CATAN/ });
  await waitForHydratedEffects(link);
  await page.evaluate(() => {
    const announcer = document.querySelector("[data-page-announcer]");
    if (announcer === null) {
      throw new Error("The page has no announcer");
    }
    new MutationObserver(() => {
      document.body.dataset.said = `${document.body.dataset.said ?? ""}[${announcer.textContent}]`;
    }).observe(announcer, { childList: true, subtree: true });
  });

  await link.click();

  await expect(pageAnnouncer(page)).toHaveText(/^CATAN/);
  await expect(page.locator("body")).toHaveAttribute(
    "data-said",
    /^\[CATAN[^[]*\]$/
  );
  await expectRouterSilent(page);
});

/** The live region that says each page's title. */
function pageAnnouncer(page: Page) {
  return page.locator("[data-page-announcer]");
}

/** Holds that the router's own announcer is no live region, so nothing is said twice. */
async function expectRouterSilent(page: Page) {
  const announcer = page.locator("next-route-announcer div");
  await expect(announcer).toHaveAttribute("aria-live", "off");
  await expect(announcer).not.toHaveAttribute("role");
}

for (const state of LOADING_STATES) {
  test(`keeps a title in the tab on ${state.name}`, async ({ page }) => {
    await openState(page, state);

    expect(await page.title()).not.toBe("");
  });
}

// A game opens in a sheet on a phone, and beside the collection in the wider window above.
test.describe("on a phone while something loads", () => {
  test.use({ viewport: PHONE });

  for (const state of LOADING_STATES) {
    test(`breaks no WCAG 2.2 AA rule on ${state.name}`, async ({ page }) => {
      await openState(page, state);

      expect(await axeViolationsOf(page)).toEqual([]);
    });
  }
});

for (const viewport of [PHONE, DESKTOP]) {
  test.describe(`at ${viewport.width} px`, () => {
    test.use({ viewport });

    for (const state of PAGE_STATES) {
      test(`gives ${state.name} one top heading, headings in order, one of each landmark and no target under 24 px`, async ({
        page,
      }) => {
        await openState(page, state);
        const { headings, landmarks, smallTargets } = await inspectPage(page);

        expect(headings.filter((heading) => levelOf(heading) === 1)).toEqual([
          expect.stringContaining(`h1 ${state.heading}`),
        ]);
        const skips = headings.filter((heading, index) => {
          const before = headings[index - 1];
          return before !== undefined && levelOf(heading) > levelOf(before) + 1;
        });
        expect(skips, headings.join("\n")).toEqual([]);
        expect(landmarks).toEqual({
          banner: state.isStaticDocument === true ? 0 : 1,
          main: 1,
          contentinfo: 1,
        });
        expect(smallTargets).toEqual([]);
      });
    }
  });
}
