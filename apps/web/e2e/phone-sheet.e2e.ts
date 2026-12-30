import { upsertCollection } from "@meeplewall/db/repositories/collections";
import type { Locator, Page } from "@playwright/test";
import { COLLECTION_3D_STORAGE_KEY } from "../src/components/CollectionViews/CollectionViews.constants";
import {
  BOX_VIEW_STORAGE_KEY,
  SHOW_FLAT_LABEL,
  TURN_BUTTONS,
} from "../src/components/GameBoxViewer/GameBoxViewer.constants";
import {
  CLOSE_GAME_LABEL,
  SHEET_HANDLE_LABEL,
} from "../src/components/GameSheet/GameSheet.constants";
import { routes } from "../src/lib/navigation/route-params";
import {
  expect as browserExpect,
  storeGame,
  test,
  waitForHydratedEffects,
} from "./browser";
import { SEED_GAME, SEED_USERNAME } from "./fixtures";

// The game page's layout where only a laid-out page can tell: a collection's game in the phone's
// sheet on the smallest window the site holds, forced colours, and a visit without JavaScript.

// three.js loads and draws its first frame in software, which takes a few seconds.
const expect = browserExpect.configure({ timeout: 20_000 });

const SMALLEST_PHONE = { width: 320, height: 568 };

const UNSIZED_USERNAME = "e2e-unsized";

const collectionPath = `/u/${SEED_USERNAME}`;
const gamePagePath = `/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`;
const gamePath = `${collectionPath}/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`;

/** Stores the visitor's choice of 3D for the game page's box and of flat covers for the view. */
async function chooseBoxIn3d(page: Page): Promise<void> {
  await page.addInitScript(
    ({ boxKey, viewKey }) => {
      localStorage.setItem(
        boxKey,
        JSON.stringify({ mode: "3d", by: "visitor" })
      );
      localStorage.setItem(
        viewKey,
        JSON.stringify({ mode: "2d", by: "visitor" })
      );
    },
    {
      boxKey: BOX_VIEW_STORAGE_KEY,
      viewKey: COLLECTION_3D_STORAGE_KEY,
    }
  );
}

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (box === null) {
    throw new Error("The element is not laid out");
  }

  return box;
}

test.describe("on the smallest phone", () => {
  test.use({ viewport: SMALLEST_PHONE });

  test("shows an open game's title beside its box and the box's controls in one row, over the collection, in the sheet's middle height", async ({
    page,
  }) => {
    await chooseBoxIn3d(page);
    await page.goto(gamePath);

    const title = page.getByRole("heading", { level: 1 });
    await expect(title).toBeInViewport({ ratio: 1 });
    const toSwitch = page.getByRole("button", {
      name: SHOW_FLAT_LABEL,
      exact: true,
    });
    await expect(toSwitch).toBeInViewport({ ratio: 1 });

    const row = await boxOf(toSwitch);
    for (const { label } of TURN_BUTTONS) {
      const button = page.getByRole("button", { name: label, exact: true });
      await expect(button).toBeInViewport({ ratio: 1 });
      const box = await boxOf(button);
      expect(box.y).toBeCloseTo(row.y, 0);
      expect(box.width).toBeGreaterThanOrEqual(24);
      expect(box.height).toBeGreaterThanOrEqual(24);
    }

    // The rail is off the first screen, and nothing runs past the window's side.
    await expect(page.getByRole("search")).not.toBeInViewport();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth)
    ).toBeLessThanOrEqual(SMALLEST_PHONE.width);
  });
});

for (const path of ["/about", "/privacy", collectionPath]) {
  test(`keeps every heading and game name at ${path} inside the window at 320 px and 200% text`, async ({
    page,
  }) => {
    await page.setViewportSize(SMALLEST_PHONE);
    await page.goto(path);
    await expect(page.locator("main h1")).toBeVisible();
    await page.addStyleTag({ content: "html { font-size: 200% !important; }" });

    const texts = await page.evaluate(() =>
      [...document.querySelectorAll("main :is(h1, h2, [data-entry-id] a)")]
        .map((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);

          return {
            text: element.textContent,
            right: range.getBoundingClientRect().right,
          };
        })
        .filter(({ text }) => text !== "")
    );
    expect(texts.length).toBeGreaterThan(1);
    expect(texts.filter(({ right }) => right > SMALLEST_PHONE.width)).toEqual(
      []
    );
  });
}

test("keeps the skip link inside the window at 320 px and 200% text", async ({
  page,
}) => {
  await page.setViewportSize(SMALLEST_PHONE);
  await page.goto("/about");
  await page.addStyleTag({ content: "html { font-size: 200% !important; }" });

  const link = page.getByRole("link", { name: "Skip to the content" });
  await link.focus();

  const box = await boxOf(link);
  expect(box.x + box.width).toBeLessThanOrEqual(SMALLEST_PHONE.width);
});

test("leaves the open game's 3D switch the only one on the page, the collection's own back once it closes", async ({
  page,
}) => {
  await chooseBoxIn3d(page);
  await page.goto(gamePath);
  const switches = page.getByRole("button", {
    name: /^(Show flat covers?|Try 3D|Cancel 3D)$/,
  });

  await expect(switches).toHaveCount(1);
  await expect(switches).toHaveAccessibleName(SHOW_FLAT_LABEL);

  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`${collectionPath}(\\?|$)`));
  await expect(switches).toHaveCount(1);
  await expect(switches).toHaveAccessibleName("Try 3D");
});

test("shows the flat cover alone under forced colours, with nothing under it in the stage", async ({
  page,
}) => {
  await page.emulateMedia({ forcedColors: "active" });
  await chooseBoxIn3d(page);
  await page.goto(routes.game({ bggId: SEED_GAME.bggId, name: "CATAN" }));

  await expect(
    page.getByRole("img", { name: "CATAN box cover" })
  ).toBeVisible();
  await expect(page.getByRole("button", { name: SHOW_FLAT_LABEL })).toHaveCount(
    0
  );
  await expect(page.locator("[data-box-stage] canvas")).toHaveCount(0);
  const stage = await boxOf(page.locator("[data-box-stage]"));
  const square = await boxOf(page.locator("[data-box-square]"));
  expect(stage.height).toBeCloseTo(square.height, 0);
});

for (const { place, path, target } of [
  { place: "a collection's pane", path: gamePath, target: "h1" },
  { place: "the game's own page", path: gamePagePath, target: "main" },
]) {
  test(`keeps focus on the content of ${place} as forced colours take the box's buttons away`, async ({
    page,
  }) => {
    await chooseBoxIn3d(page);
    await page.goto(path);
    const button = page.locator("fieldset button").first();
    await expect(button).toBeVisible();
    await button.focus();

    await page.emulateMedia({ forcedColors: "active" });

    await expect(button).toHaveCount(0);
    await expect(page.locator(target)).toBeFocused();
  });
}

test.describe("in a narrow sheet", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("moves focus only down the sheet, from the box to its icons, then an expansion's base games under them", async ({
    page,
  }) => {
    await chooseBoxIn3d(page);
    await page.goto(`${collectionPath}/g/926-catan-cities-knights`);
    const sheet = page.locator("[data-game-pane][data-open]");
    const buttons = sheet.locator("fieldset button");
    await expect(buttons).toHaveCount(TURN_BUTTONS.length);
    const base = sheet
      .getByRole("heading", { name: "Expansion for" })
      .locator("+ ul a");
    await sheet.locator("canvas").focus();

    const tops = [(await boxOf(sheet.locator("canvas"))).y];
    for (const stop of [
      sheet.getByRole("button", { name: SHOW_FLAT_LABEL, exact: true }),
      ...(await buttons.all()),
      base.first(),
    ]) {
      await page.keyboard.press("Tab");
      await expect(stop).toBeFocused();
      tops.push((await boxOf(stop)).y);
    }

    expect(tops).toEqual(tops.toSorted((first, second) => first - second));
    // The title keeps the box's side, and nothing else stands there.
    const title = await boxOf(sheet.getByRole("heading", { level: 1 }));
    expect(title.y).toBeLessThan((await boxOf(buttons.first())).y);
  });

  /** Where the note's room, the facts and what follows the facts sit in the open sheet. */
  async function sheetTops(page: Page) {
    const sheet = page.locator("[data-game-pane][data-open]");
    await expect(sheet.getByRole("heading", { level: 1 })).toBeVisible();
    const facts = sheet.locator("dl").first();
    const next = sheet.locator("dl + *").first();
    await expect(next).toBeVisible();

    return {
      note: (await boxOf(sheet.locator('[class*="noteRoom"]'))).y,
      facts: (await boxOf(facts)).y,
      factsEnd: (await boxOf(facts)).y + (await boxOf(facts)).height,
      next: (await boxOf(next)).y,
    };
  }

  test("keeps the size note under the box, above the facts, under forced colours", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto(gamePath);

    const tops = await sheetTops(page);

    expect(tops.note).toBeLessThan(tops.facts);
    expect(tops.next - tops.factsEnd).toBeLessThan(24);
  });

  test("leaves no gap in the details of a game with no size", async ({
    page,
    seededDatabase,
  }) => {
    const bggId = 97_000_001;
    await storeGame(seededDatabase, {
      bggId,
      name: "E2E Unsized Game",
      isSized: false,
    });
    await upsertCollection(seededDatabase, {
      username: UNSIZED_USERNAME,
      source: "xmlapi2",
      fetchedAt: new Date(),
      items: [
        { bggGameId: bggId, owned: true, userRating: null, sortIndex: 0 },
      ],
    });
    await page.goto(`/u/${UNSIZED_USERNAME}/g/${bggId}-e2e-unsized-game`);

    const tops = await sheetTops(page);

    expect(tops.note).toBeLessThan(tops.facts);
    expect(tops.next - tops.factsEnd).toBeLessThan(24);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  for (const { path, subject } of [
    { path: collectionPath, subject: "collection" },
    { path: gamePath, subject: "collection" },
    { path: gamePagePath, subject: "game" },
  ]) {
    test(`says at ${path} that the ${subject} needs JavaScript, with no skeleton`, async ({
      page,
    }) => {
      await page.goto(path);

      // Playwright's text queries skip a `noscript`, shown or not.
      const line = page.locator("noscript p");
      await expect(line).toHaveText(
        `Showing this ${subject} needs JavaScript.`
      );
      await expect(line).toBeInViewport();
      for (const skeleton of await page
        .locator('main [aria-hidden="true"]')
        .all()) {
        await expect(skeleton).toBeHidden();
      }
    });
  }
});

test("keeps a spine's open list behind the phone's sheet", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${gamePath}?view=spine`);
  const sheet = page.locator("[data-game-pane][data-open]");
  const count = page.getByRole("button", { name: /expansions? of CATAN/ });
  await waitForHydratedEffects(count);
  // A window where the middle sheet's top, 40% down, comes just under the count, so the count's
  // list opens down over the sheet's place.
  const countBox = await boxOf(count);
  const height = Math.ceil((countBox.y + countBox.height + 8) / 0.4);
  await page.setViewportSize({ width: 390, height });
  await expect
    .poll(async () => (await boxOf(sheet)).y)
    .toBeCloseTo(height * 0.4, 0);
  const sheetTop = (await boxOf(sheet)).y;
  await count.click();

  const list = page.getByRole("list", { name: "Expansions of CATAN" });
  const listBox = await boxOf(list);
  const spot = {
    x: listBox.x + listBox.width / 2,
    y: listBox.y + listBox.height - 2,
  };
  expect(spot.y).toBeGreaterThan(sheetTop);
  expect(
    await page.evaluate(
      ({ x, y }) =>
        document
          .elementFromPoint(x, y)
          ?.closest("[data-game-pane][data-open]") !== null,
      spot
    )
  ).toBe(true);
});

test("takes a sheet caught as it moves from where it stands, sliding in, stepping up and sliding out", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 390, height: 800 });
  await page.goto(collectionPath);
  const link = page
    .locator("#collection-view")
    .getByRole("link", { name: "CATAN", exact: true });
  await waitForHydratedEffects(link);
  // Slow and even, so a press lands midway however busy the machine is.
  await page.addStyleTag({
    content:
      ":root { --ds-duration-sheet: 8000ms !important; --ds-duration-sheet-exit: 8000ms !important; --ds-ease: linear !important; }",
  });
  const sheet = page.locator("[data-game-pane][data-open]");
  const handle = sheet.getByRole("button", { name: SHEET_HANDLE_LABEL });
  const topOfSheet = async () => (await boxOf(sheet)).y;

  /** Presses the moving handle, and checks the sheet stops there. */
  async function catchSheet(): Promise<number> {
    await page.waitForTimeout(1500);
    const { x, y, width, height } = await boxOf(handle);
    await page.mouse.move(x + width / 2, y + height / 2);
    const before = await topOfSheet();
    await page.mouse.down();
    const caught = await topOfSheet();
    expect(Math.abs(caught - before)).toBeLessThanOrEqual(24);
    await page.waitForTimeout(500);
    expect(Math.abs((await topOfSheet()) - caught)).toBeLessThanOrEqual(1);

    return caught;
  }

  await link.click();
  await expect(sheet.getByRole("heading", { level: 1 })).toBeAttached();
  const slidingIn = await catchSheet();
  expect(slidingIn).toBeGreaterThan(340);
  // A press that never moved is a tap, which sends the sheet up a height from there.
  await page.mouse.up();

  const settling = await catchSheet();
  expect(settling).toBeLessThan(slidingIn);
  expect(settling).toBeGreaterThan(80);
  await page.mouse.up();

  // It leaves from where it is, rather than from the height it was bound for.
  const standing = await topOfSheet();
  await sheet.getByRole("link", { name: /^Back to/ }).evaluate((element) => {
    element.dispatchEvent(
      new MouseEvent("click", { bubbles: true, cancelable: true, detail: 1 })
    );
  });
  expect(Math.abs((await topOfSheet()) - standing)).toBeLessThanOrEqual(24);
});

for (const viewport of [
  SMALLEST_PHONE,
  { width: 768, height: 1024 },
  { width: 1200, height: 800 },
  { width: 1600, height: 900 },
]) {
  test(`closes the game from the X in its corner, clear of the way back and in reach as the game scrolls, at ${viewport.width} px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.goto(gamePath);
    const pane = page.locator("[data-game-pane][data-open]");
    const close = pane.getByRole("button", { name: CLOSE_GAME_LABEL });
    const back = pane.getByRole("link", { name: /^Back to/ });
    await waitForHydratedEffects(back);

    const button = await boxOf(close);
    expect(button.x + button.width).toBeLessThanOrEqual(viewport.width);
    const link = await boxOf(back);
    expect(
      link.x + link.width <= button.x || link.y >= button.y + button.height
    ).toBe(true);

    await pane.evaluate((element) => {
      element.scrollTop = element.scrollHeight;
    });
    await expect(close).toBeInViewport({ ratio: 1 });
    await close.click();

    await expect(pane).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`${collectionPath}$`));
  });
}
