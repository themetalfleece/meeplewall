import { expect } from "@playwright/test";
import { test, waitForHydratedEffects } from "./browser";

// A press shrinks a button, and a release outside it is no click, so a press at the very edge
// must still land.

/** Just inside the edge, less than the press takes off it. */
const INSIDE_PX = 0.1;
/** Longer than the press takes to shrink the button. */
const HOLD_MS = 250;

test.use({
  viewport: { width: 1280, height: 900 },
  serviceWorkers: "block",
});

for (const edge of ["top", "bottom", "left", "right"] as const) {
  test(`takes a press at the ${edge} edge of a button`, async ({ page }) => {
    await page.goto("/u/seed-user");
    const grid = page.getByRole("link", { name: "Grid", exact: true });
    await waitForHydratedEffects(grid);
    const box = await grid.boundingBox();
    if (box === null) {
      throw new Error("The button is not shown");
    }
    const places = {
      top: { x: box.x + box.width / 2, y: box.y + INSIDE_PX },
      bottom: { x: box.x + box.width / 2, y: box.y + box.height - INSIDE_PX },
      left: { x: box.x + INSIDE_PX, y: box.y + box.height / 2 },
      right: { x: box.x + box.width - INSIDE_PX, y: box.y + box.height / 2 },
    };

    await page.mouse.move(places[edge].x, places[edge].y);
    await page.mouse.down();
    await page.waitForTimeout(HOLD_MS);
    await page.mouse.up();

    await expect(page).toHaveURL(/view=grid/);
  });
}
