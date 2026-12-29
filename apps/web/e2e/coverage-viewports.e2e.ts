import { expect, test } from "./browser";
import { blockFaultsOf, inspectPage } from "./coverage-inspect";
import {
  LOADING_STATES,
  openState,
  PAGE_STATES,
  STRESS_STATES,
} from "./coverage-pages";

// Every kind of page at every width the site holds, with ordinary data and with the worst: the
// page never scrolls sideways, no text is cut off or runs past the window, and every control can
// be brought into the window with nothing over it.

// The page's requests go to the test's own stand-ins, never through the service worker.
test.use({ serviceWorkers: "block" });

interface Viewport {
  name: string;
  width: number;
  height: number;
  /** What a reader's own settings add to the page. */
  css?: string;
}

const VIEWPORTS: Viewport[] = [
  { name: "320 px", width: 320, height: 568 },
  { name: "375 px", width: 375, height: 667 },
  { name: "768 px", width: 768, height: 1024 },
  { name: "1024 px", width: 1024, height: 768 },
  { name: "1280 px", width: 1280, height: 800 },
  { name: "1920 px", width: 1920, height: 1080 },
  { name: "a phone on its side", width: 667, height: 375 },
  {
    name: "320 px with text at 200%",
    width: 320,
    height: 568,
    css: "html { font-size: 200% !important; }",
  },
  {
    // The overrides of WCAG 1.4.12.
    name: "320 px with wide text spacing",
    width: 320,
    height: 568,
    css: "* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-block-end: 2em !important; }",
  },
];

for (const viewport of VIEWPORTS) {
  test.describe(`at ${viewport.name}`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    for (const state of [...PAGE_STATES, ...STRESS_STATES, ...LOADING_STATES]) {
      test(`shows ${state.name} whole, with no sideways scroll, no block over another and no control covered`, async ({
        page,
      }) => {
        await openState(page, state);
        // A long list's entries away from the window are not laid out until they are near it, so
        // all are asked for, or those would be measured at their guessed height. Their transition
        // would hold the change back.
        await page.addStyleTag({
          content:
            "[data-entry-id] { content-visibility: visible !important; transition: none !important; }",
        });
        if (viewport.css !== undefined) {
          await page.addStyleTag({ content: viewport.css });
        }
        expect(await blockFaultsOf(page)).toEqual([]);
        const { sidewaysOverflowPx, lostText, coveredControls } =
          await inspectPage(page);

        expect({ sidewaysOverflowPx, lostText, coveredControls }).toEqual({
          sidewaysOverflowPx: 0,
          lostText: [],
          coveredControls: [],
        });
      });
    }
  });
}
