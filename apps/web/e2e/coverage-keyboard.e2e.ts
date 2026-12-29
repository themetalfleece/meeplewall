import type { Page } from "@playwright/test";
import {
  expect,
  expectFocusKept,
  test,
  waitForHydratedEffects,
  waitForMotionEnd,
} from "./browser";
import { openState, PAGE_STATES } from "./coverage-pages";
import { SEED_USERNAME } from "./fixtures";

// The site with no pointer: Tab reaches every control of every page in turn, each showing its
// focus and never wholly covered, and the main visit, from a username to a game and back, runs on
// keys alone.

// The page's requests go to the test's own stand-ins, never through the service worker.
test.use({ serviceWorkers: "block" });

const PHONE = { width: 375, height: 667 };
/** A phone on its side, where little room is left above the install prompt. */
const SIDEWAYS_PHONE = { width: 667, height: 375 };
const DESKTOP = { width: 1280, height: 800 };

/** More stops than any page here has, so a trap ends the walk. */
const MAX_STOPS = 150;

/** Puts focus before the first control of the page, or of the modal dialog open over it, whatever the state left it on. */
async function startBeforePage(page: Page): Promise<void> {
  await page.evaluate(() => {
    const start = document.createElement("span");
    start.tabIndex = -1;
    const modal = [...document.querySelectorAll("dialog:modal")].at(-1);
    (modal ?? document.body).prepend(start);
    start.focus();
  });
  // Focus leaving a list closes it, and one still fading out has no stop.
  await waitForMotionEnd(page);
}

/** Names every control Tab should reach, those of an open modal dialog alone, writing its place in the list on the element. */
async function markTabStops(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const root =
      [...document.querySelectorAll("dialog:modal")].at(-1) ?? document;
    const candidates = root.querySelectorAll<HTMLElement>(
      "a[href], button, input, select, textarea, summary, [tabindex]"
    );
    return [...candidates]
      .filter(
        (element) =>
          element.tabIndex >= 0 &&
          !element.matches(":disabled") &&
          // A radio group is one stop, at its pick; the arrow keys go between its choices.
          !element.matches('[type="radio"]:not(:checked)') &&
          element.checkVisibility({ visibilityProperty: true })
      )
      .map((element, index) => {
        element.dataset.e2eStop = String(index);
        const words =
          element.getAttribute("aria-label") ??
          (element.textContent?.trim() ||
            element.querySelector("img")?.alt ||
            element.id);
        return `${index} <${element.tagName.toLowerCase()}> ${words.slice(0, 50)}`;
      });
  });
}

/** Where focus is: the marked stop, and whether a visitor can see it there. */
async function readFocus(page: Page): Promise<{
  stop: number | null;
  /** Whether focus is on the page itself, past its last control. */
  isOnPage: boolean;
  isIndicated: boolean;
  isInSight: boolean;
}> {
  return page.evaluate(() => {
    const focused = document.activeElement;
    if (
      !(focused instanceof HTMLElement) ||
      focused.dataset.e2eStop === undefined
    ) {
      return {
        stop: null,
        isOnPage: focused === null || focused === document.body,
        isIndicated: false,
        isInSight: false,
      };
    }
    // A styled control draws its ring on what stands in for it, inside its label.
    const label = focused.closest("label");
    const drawn = [focused, ...(label?.querySelectorAll("*") ?? [])];
    const box = focused.getBoundingClientRect();
    // Not wholly covered (WCAG 2.4.11): one of nine points inside it shows it.
    const isInSight = [0.1, 0.5, 0.9].some((x) =>
      [0.1, 0.5, 0.9].some((y) => {
        const hit = document.elementFromPoint(
          box.left + box.width * x,
          box.top + box.height * y
        );
        return (
          hit !== null &&
          (focused.contains(hit) ||
            hit.contains(focused) ||
            label?.contains(hit) === true ||
            // Two range inputs share one track and take presses on their thumbs alone.
            (focused.matches('[type="range"]') &&
              focused.parentElement?.contains(hit) === true))
        );
      })
    );

    return {
      stop: Number(focused.dataset.e2eStop),
      isOnPage: false,
      isIndicated: drawn.some((element) => {
        const { outlineStyle, outlineWidth } = getComputedStyle(element);
        return outlineStyle !== "none" && Number.parseFloat(outlineWidth) >= 1;
      }),
      isInSight,
    };
  });
}

/**
 * Whether the focused control looks different without focus, for one whose ring is on a part no
 * script can read, such as a slider's thumb. Focus is back on it afterwards.
 */
async function changesOnFocus(page: Page): Promise<boolean> {
  const control = page.locator(":focus");
  const box = await control.boundingBox();
  if (box === null) {
    return false;
  }
  const clip = {
    x: Math.max(box.x - 8, 0),
    y: Math.max(box.y - 8, 0),
    width: box.width + 16,
    height: box.height + 16,
  };
  const focused = await page.screenshot({ clip });
  const handle = await control.elementHandle();
  await handle?.evaluate((element) => {
    if (element instanceof HTMLElement) {
      element.blur();
    }
  });
  const blurred = await page.screenshot({ clip });
  await handle?.focus();

  return !focused.equals(blurred);
}

for (const { viewport, states } of [
  { viewport: PHONE, states: PAGE_STATES },
  { viewport: DESKTOP, states: PAGE_STATES },
  {
    viewport: SIDEWAYS_PHONE,
    states: PAGE_STATES.filter(({ name }) => name.includes("install")),
  },
]) {
  test.describe(`at ${viewport.width} px`, () => {
    test.use({ viewport });

    for (const state of states) {
      test(`reaches every control of ${state.name} with Tab, once each and in order, its focus seen`, async ({
        page,
      }) => {
        await openState(page, state);
        await startBeforePage(page);
        const stops = await markTabStops(page);
        expect(stops.length).toBeGreaterThan(0);

        const reached: string[] = [];
        const unseen: string[] = [];
        for (let press = 0; press < MAX_STOPS; press += 1) {
          await page.keyboard.press("Tab");
          const focus = await readFocus(page);
          const stop = focus.stop === null ? undefined : stops[focus.stop];
          if (
            focus.isOnPage ||
            (stop !== undefined && reached.includes(stop))
          ) {
            break;
          }
          if (stop === undefined) {
            // Firefox stops on a box that scrolls, such as the game's pane, before what is in it.
            continue;
          }
          reached.push(stop);
          if (!focus.isIndicated && !(await changesOnFocus(page))) {
            unseen.push(`${stop}: no focus ring`);
          }
          if (!focus.isInSight) {
            unseen.push(`${stop}: covered or off the window`);
          }
        }

        expect(reached).toEqual(stops);
        expect(unseen).toEqual([]);
      });
    }
  });
}

test("goes from a username to a game and back on keys alone, focus following", async ({
  page,
}) => {
  await page.goto("/");
  const field = page.getByRole("textbox", { name: "BoardGameGeek username" });
  await field.focus();
  await page.keyboard.type(SEED_USERNAME);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(new RegExp(`/u/${SEED_USERNAME}(\\?|$)`));

  const entry = page
    .getByRole("main")
    .getByRole("link", { name: "CATAN", exact: true });
  await expect(entry).toBeVisible();
  await entry.focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/g\/13-catan/);
  const title = page.getByRole("heading", { level: 1, name: "CATAN" });
  await expect(title).toBeFocused();
  await expectFocusKept(page, "opening a game");

  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(new RegExp(`/u/${SEED_USERNAME}(\\?|$)`));
  await expect(entry).toBeFocused();
  await expectFocusKept(page, "closing a game");
});

test("opens a game's expansions in the spine view on keys alone, and closes them on Escape", async ({
  page,
}) => {
  await page.goto(`/u/${SEED_USERNAME}?view=spine`);
  const count = page.getByRole("button", { name: /expansion/ });
  await waitForHydratedEffects(count);
  await count.focus();
  await page.keyboard.press("Enter");
  const expansion = page.getByRole("link", { name: "Catan: Cities & Knights" });
  await expect(expansion).toBeVisible();

  await page.keyboard.press("Tab");
  await expect(expansion).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(expansion).toBeHidden();
  await expect(count).toBeFocused();
});

test("moves focus past the header from the skip link", async ({ page }) => {
  await page.goto("/about");
  await page.keyboard.press("Tab");
  const skipLink = page.getByRole("link", { name: "Skip to the content" });
  await expect(skipLink).toBeFocused();
  await expect(skipLink).toBeInViewport({ ratio: 1 });

  await page.keyboard.press("Enter");

  await expect(page.getByRole("main")).toBeFocused();
});
