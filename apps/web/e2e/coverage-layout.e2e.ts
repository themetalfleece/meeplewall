import type { Locator, Page, Route } from "@playwright/test";
import { routes } from "../src/lib/navigation/route-params";
import { expect, test, waitForHydratedEffects } from "./browser";
import { BIG_USERNAME } from "./coverage-data";
import { holdNavigations } from "./coverage-pages";
import { SEED_GAME } from "./fixtures";

// Where things stand on the page: a collection's place as a game opens beside it, a phone sheet's
// own background while its game loads, what the first screen holds, and the pane's scroll bar.

// The page's requests go to the test's own stand-ins, never through the service worker.
test.use({ serviceWorkers: "block" });

/** The view's entry at `index`, and its own name link. */
function entryAt({ page, index }: { page: Page; index: number }) {
  const entry = page.locator("#collection-view [data-entry-id]").nth(index);

  return { entry, link: entry.locator('a[href]:not([tabindex="-1"])').first() };
}

/** The top of the entry at `index`, in the window's pixels. */
function topOf({ page, index }: { page: Page; index: number }) {
  return entryAt({ page, index }).entry.evaluate(
    (element) => element.getBoundingClientRect().top
  );
}

/** Opens the big collection's `view` in a window `width` px wide, its entry at `index` centred. */
async function showEntry({
  page,
  view,
  width,
  index,
}: {
  page: Page;
  view: string;
  width: number;
  index: number;
}) {
  await page.setViewportSize({ width, height: 800 });
  await page.goto(`${routes.collection(BIG_USERNAME)}?view=${view}`);
  const { entry, link } = entryAt({ page, index });
  await expect(link).toBeVisible();
  await waitForHydratedEffects(link);
  await entry.evaluate((element) =>
    element.scrollIntoView({ block: "center", behavior: "instant" })
  );

  return { entry, link };
}

/** Closes the open game as `how` says, and waits past the frames the browser may scroll in. */
async function closeGame({ page, how }: { page: Page; how: string }) {
  if (how === "Escape") {
    await page.keyboard.press("Escape");
  } else if (how === "Close") {
    await page
      .locator("[data-game-pane][data-open]")
      .getByRole("link", { name: /^Back to/ })
      .click();
  } else {
    await page.goBack();
  }
  await expect(page.locator("[data-game-pane][data-open]")).toHaveCount(0);
  await expect(page).toHaveURL(/\/u\/[^/]+$/);
  await page.waitForTimeout(300);
}

for (const width of [1280, 1920]) {
  for (const view of ["column", "grid", "spine"]) {
    for (const index of [50, 200, 390]) {
      test(`puts the page back on Back from entry ${index} of the ${view} view at ${width} px`, async ({
        page,
      }) => {
        const { link } = await showEntry({ page, view, width, index });
        const place = await page.evaluate(() => window.scrollY);
        await link.press("Enter");
        await expect(
          page.locator("[data-game-pane][data-open] h1")
        ).toBeFocused();

        await closeGame({ page, how: "Back" });

        expect(
          Math.abs((await page.evaluate(() => window.scrollY)) - place)
        ).toBeLessThanOrEqual(1);
      });
    }
  }
}

for (const view of ["column", "grid", "spine"]) {
  for (const how of ["Escape", "Close"]) {
    test(`keeps a game's entry where the visitor scrolled it to beside the ${view} view as ${how} closes it`, async ({
      page,
    }) => {
      const { link } = await showEntry({ page, view, width: 1280, index: 200 });
      await link.press("Enter");
      await expect(
        page.locator("[data-game-pane][data-open] h1")
      ).toBeFocused();
      await page.evaluate(() => window.scrollBy(0, 40));
      const before = await topOf({ page, index: 200 });

      await closeGame({ page, how });

      expect(
        Math.abs((await topOf({ page, index: 200 })) - before)
      ).toBeLessThanOrEqual(1);
    });
  }
}

/**
 * Opens the entry at `first` of the big collection's grid, whose game never arrives, every request
 * for another game waiting too, prefetches included. The returned function answers those.
 */
async function openHeldGame({ page, first }: { page: Page; first: number }) {
  const waiting: Route[] = [];
  let held: string | null = null;
  let isAnswered = false;
  const isHeld = (route: Route) =>
    held !== null && new URL(route.request().url()).pathname === held;
  await page.route(
    (url) => url.searchParams.has("_rsc") && url.pathname.includes("/g/"),
    async (route) => {
      if (isAnswered && !isHeld(route)) {
        await route.fallback();
        return;
      }
      waiting.push(route);
    }
  );
  const { link } = await showEntry({
    page,
    view: "grid",
    width: 1280,
    index: first,
  });
  held = await link.evaluate((element) =>
    element instanceof HTMLAnchorElement ? element.pathname : null
  );
  await link.press("Enter");
  await expect(page.locator("[data-game-pane][data-open]")).toBeVisible();

  return async () => {
    isAnswered = true;
    for (const route of waiting) {
      if (!isHeld(route)) {
        await route.fallback();
      }
    }
    await expect(page.locator("[data-game-pane][data-open] h1")).toBeFocused();
  };
}

test("leaves the page where the visitor scrolls it while a second game is on its way, the first never shown", async ({
  page,
}) => {
  const answerOthers = await openHeldGame({ page, first: 200 });
  await entryAt({ page, index: 201 }).link.press("Enter");
  await page.evaluate(() => window.scrollBy(0, 60));
  const place = await page.evaluate(() => window.scrollY);

  await answerOthers();

  expect(
    Math.abs((await page.evaluate(() => window.scrollY)) - place)
  ).toBeLessThanOrEqual(1);
});

for (const [second, focus] of [
  [30, "in the game"],
  [380, "in the game"],
  [30, "on the header"],
  [380, "on the header"],
] as const) {
  test(`shows entry ${second} again on Back with focus ${focus}, its game opened after a scroll from entry 200, whose game never arrived`, async ({
    page,
  }) => {
    const answerOthers = await openHeldGame({ page, first: 200 });
    const { entry, link } = entryAt({ page, index: second });
    await entry.evaluate((element) =>
      element.scrollIntoView({ block: "center", behavior: "instant" })
    );
    await link.press("Enter");
    await answerOthers();
    if (focus === "on the header") {
      await page
        .locator("header a")
        .first()
        .evaluate((element) => {
          if (element instanceof HTMLElement) {
            element.focus({ preventScroll: true });
          }
        });
    }

    await closeGame({ page, how: "Back" });

    await expect(entry).toBeInViewport({ ratio: 0.9 });
  });
}

for (const path of [routes.collection("seed-user"), routes.home()]) {
  test(`wraps the title of ${path} the same before the site's fonts load`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: 412, height: 823 });
    const title = page.getByRole("heading", { level: 1 });
    const heightOf = () =>
      title.evaluate((element) => element.getBoundingClientRect().height);
    await page.goto(path);
    await page.evaluate(() => document.fonts.ready);
    const loaded = await heightOf();

    await page.route("**/*.woff2", (route) => route.abort());
    await page.goto(path);
    await expect(title).toBeVisible();

    expect(Math.abs((await heightOf()) - loaded)).toBeLessThanOrEqual(1);
  });
}

for (const width of [1280, 1440, 1920]) {
  for (const view of ["column", "grid", "spine"]) {
    for (const index of [50, 200]) {
      test(`keeps entry ${index} of the ${view} view where it is as its game opens beside it at ${width} px, and puts the page back as it closes`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(`${routes.collection(BIG_USERNAME)}?view=${view}`);
        const { entry, link } = entryAt({ page, index });
        await expect(link).toBeVisible();
        await waitForHydratedEffects(link);
        await entry.evaluate((element) =>
          element.scrollIntoView({ block: "center", behavior: "instant" })
        );
        const place = await page.evaluate(() => window.scrollY);
        const before = await topOf({ page, index });

        // Measured from the frame the pane first shows in, so no jump goes unseen.
        const tops = await link.evaluate(async (element) => {
          const target = element.closest("[data-entry-id]");
          if (!(element instanceof HTMLElement) || target === null) {
            return [];
          }
          element.focus({ preventScroll: true });
          element.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              detail: 1,
            })
          );
          const seen: number[] = [];
          for (let frame = 0; frame < 60; frame += 1) {
            await new Promise((resolve) => requestAnimationFrame(resolve));
            if (document.querySelector("[data-game-pane][data-open]")) {
              seen.push(target.getBoundingClientRect().top);
            }
          }

          return seen;
        });

        expect(tops.length).toBeGreaterThan(0);
        for (const top of tops) {
          expect(Math.abs(top - before)).toBeLessThanOrEqual(1);
        }
        await expect(
          page.locator("[data-game-pane][data-open] h1")
        ).toBeFocused();
        expect(
          Math.abs((await topOf({ page, index })) - before)
        ).toBeLessThanOrEqual(1);

        await page.keyboard.press("Escape");
        await expect(page.locator("[data-game-pane][data-open]")).toHaveCount(
          0
        );
        expect(await page.evaluate(() => window.scrollY)).toBe(place);
        await expect(link).toBeFocused();
      });
    }
  }
}

for (const how of ["Escape", "Close"]) {
  for (const [way, by] of [
    ["up", 3000],
    ["down", -3000],
  ] as const) {
    test(`shows the whole entry of a game ${how} closes with focus on the header while the page still glides ${way} to it`, async ({
      page,
    }) => {
      await page.emulateMedia({ reducedMotion: "no-preference" });
      const { link } = await showEntry({
        page,
        view: "grid",
        width: 1280,
        index: 200,
      });
      await link.press("Enter");
      const pane = page.locator("[data-game-pane][data-open]");
      await expect(pane.locator("h1")).toBeFocused();
      const opened = page.url();
      // The next game's entry is then far off the window.
      await page.evaluate(
        (top) => window.scrollBy({ top, behavior: "instant" }),
        by
      );
      const from = await page.evaluate(() => window.scrollY);
      await pane.getByRole("link", { name: /^Next/ }).focus();
      await page.keyboard.press("Enter");
      await expect(page).not.toHaveURL(opened);
      if (how === "Close") {
        // The link to click comes with the game, after its skeleton.
        await expect(pane.locator("h1")).toBeAttached();
      }
      await page.waitForFunction(
        (top) => Math.abs(window.scrollY - top) > 50,
        from
      );

      // At once, before the glide ends: no focus outside the pane brings the entry back itself.
      await page.evaluate((key) => {
        document
          .querySelector<HTMLElement>("header a")
          ?.focus({ preventScroll: true });
        if (key === "Escape") {
          document.activeElement?.dispatchEvent(
            new KeyboardEvent("keydown", {
              key,
              bubbles: true,
              cancelable: true,
            })
          );
          return;
        }
        [
          ...document.querySelectorAll<HTMLElement>(
            "[data-game-pane][data-open] a"
          ),
        ]
          .find((element) => element.textContent?.startsWith("Back to"))
          ?.dispatchEvent(
            new MouseEvent("click", {
              bubbles: true,
              cancelable: true,
              detail: 1,
            })
          );
      }, how);

      await expect(pane).toHaveCount(0);
      // Longer than the glide would have taken.
      await page.waitForTimeout(1000);
      await expect(entryAt({ page, index: 201 }).entry).toBeInViewport({
        ratio: 0.99,
      });
    });
  }
}

test("keeps a phone sheet opaque while its game loads", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await holdNavigations(page);
  await page.goto(`${routes.collection("seed-user")}?view=column`);
  await page
    .locator("#collection-view")
    .getByRole("link", { name: "CATAN", exact: true })
    .click();
  const pane = page.locator("[data-game-pane][data-open]");
  await expect(pane).toHaveAttribute("aria-busy", "true");
  // Past the delay the dimming waits, and its fade.
  await page.waitForTimeout(1000);

  expect(
    await pane.evaluate((element) => getComputedStyle(element).opacity)
  ).toBe("1");
});

for (const [width, height] of [
  [768, 700],
  [600, 960],
  [768, 1024],
  [820, 1180],
] as const) {
  test(`shows a game's title on the first screen at ${width} by ${height} px, where its skeleton held it`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    const path = routes.game({ bggId: SEED_GAME.bggId, name: SEED_GAME.slug });
    await page.goto(path);
    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toBeInViewport({ ratio: 1 });
    const top = await title.evaluate(
      (element) => element.getBoundingClientRect().top
    );

    await holdNavigations(page);
    await page
      .getByRole("main")
      .getByRole("link", { name: /Cities & Knights/ })
      .click();
    const placeholder = page.locator('[aria-busy="true"] [data-pane-title]');
    await expect(placeholder).toBeAttached();
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(
      Math.abs(
        (await placeholder.evaluate(
          (element) => element.getBoundingClientRect().top
        )) - top
      )
    ).toBeLessThanOrEqual(1);
  });
}

/** Where the title ends and the facts start, in a game or in its skeleton. */
async function titleRoomOf(details: Locator) {
  return details.evaluate((element) => {
    const title = element.querySelector("[data-pane-title]");
    const facts = title?.nextElementSibling;
    if (title === null || !facts) {
      throw new Error("The page shows no title and facts");
    }

    return {
      height: title.getBoundingClientRect().height,
      factsTop: facts.getBoundingClientRect().top + window.scrollY,
    };
  });
}

for (const [width, isWrapped] of [
  [320, true],
  [768, false],
  [1280, true],
] as const) {
  test(`holds a game's title on as many lines as it takes at ${width} px, however it is opened`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    const path = "/g/926-catan-cities-knights";
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const shown = await titleRoomOf(page.locator("main article"));
    const lineHeight = await page
      .getByRole("heading", { level: 1 })
      .evaluate((heading) => parseFloat(getComputedStyle(heading).lineHeight));
    expect(shown.height > lineHeight * 1.5).toBe(isWrapped);

    // The page as a slow server sends it: its shell, and the game still to come.
    const skeleton = page.locator('main > [aria-busy="true"]');
    await page.route(`**${path}`, async (route) => {
      const response = await route.fetch();
      const html = await response.text();
      await route.fulfill({
        response,
        body: html.slice(0, html.indexOf("</main>")),
      });
    });
    await page.goto(path, { waitUntil: "commit" });
    await expect(skeleton).toBeVisible();
    expect(await titleRoomOf(skeleton)).toEqual(shown);
    await page.unrouteAll();

    await page.goto(
      routes.game({ bggId: SEED_GAME.bggId, name: SEED_GAME.slug })
    );
    await holdNavigations(page);
    await page
      .getByRole("main")
      .getByRole("link", { name: /Cities & Knights/ })
      .click();
    await expect(skeleton).toBeVisible();
    expect(await titleRoomOf(skeleton)).toEqual(shown);
  });
}

for (const width of [320, 375, 1920]) {
  test(`breaks no word of the home page's heading at ${width} px with text at 200%`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 667 });
    await page.goto(routes.home());
    await page.addStyleTag({
      content: "html { font-size: 200% !important; }",
    });
    await page.evaluate(() => document.fonts.ready.then(() => undefined));

    const broken = await page
      .getByRole("heading", { level: 1 })
      .evaluate((heading) => {
        const text = heading.firstChild;
        const words = [...(heading.textContent ?? "").matchAll(/\S+/g)];

        return words
          .filter(({ 0: word, index }) => {
            const range = document.createRange();
            if (text === null) {
              return true;
            }
            range.setStart(text, index);
            range.setEnd(text, index + word.length);

            return range.getClientRects().length > 1;
          })
          .map(([word]) => word);
      });

    expect(broken).toEqual([]);
  });
}

test("gives the box a phone held sideways the page's width, its controls inside it", async ({
  page,
}) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto(
    routes.game({ bggId: SEED_GAME.bggId, name: SEED_GAME.slug })
  );
  const stage = page.locator("[data-box-stage]").first();
  await expect(stage).toBeVisible();
  await waitForHydratedEffects(page.getByRole("heading", { level: 1 }));

  const box = await stage.evaluate((element) => {
    const { right, width } = element.getBoundingClientRect();
    const controls = [
      ...(element.closest("main")?.querySelectorAll("button") ?? []),
    ].filter((button) => button.checkVisibility());

    return {
      width,
      controls: controls.length,
      past: controls.filter(
        (button) => button.getBoundingClientRect().right > right + 1
      ).length,
    };
  });
  expect(box.width).toBeGreaterThan(500);
  expect(box.controls).toBeGreaterThan(0);
  expect(box.past).toBe(0);
});

test("keeps the open game's content clear of a scroll bar drawn over its pane's edge", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(
    `${routes.collection("seed-user")}/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`
  );
  const pane = page.locator("[data-game-pane][data-open]");
  await expect(pane.locator("[data-box-stage]").first()).toBeVisible();

  const room = await pane.evaluate((element) => {
    const { left } = element.getBoundingClientRect();
    // A bar that takes its room is outside `clientWidth`; one drawn over the pane is inside it.
    const edge = left + element.clientLeft + element.clientWidth;
    const ends = [...element.querySelectorAll("a[href], button, p, h1")]
      .filter((content) => content.checkVisibility())
      .map((content) => content.getBoundingClientRect().right);

    return edge - Math.max(...ends);
  });

  expect(room).toBeGreaterThanOrEqual(15);
});
