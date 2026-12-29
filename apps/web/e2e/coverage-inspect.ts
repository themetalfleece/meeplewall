import type { Page } from "@playwright/test";
import { waitForMotionEnd } from "./browser";

// What the coverage suites read off a laid-out page that axe does not: text cut off or run past
// the window, controls covered by something else, targets too small, and the page's outline.

/** One look at a page, each fault as a line naming the element and what is wrong with it. */
export interface PageInspection {
  /** How far the page scrolls sideways, in pixels. */
  sidewaysOverflowPx: number;
  /** Text that runs past the window's sides or is cut off with no ellipsis to say so. */
  lostText: string[];
  /** Controls no scroll position brings into the window with nothing over them. */
  coveredControls: string[];
  /** Controls under 24 px that are neither in a sentence nor spaced as WCAG 2.5.8 allows. */
  smallTargets: string[];
  /** The shown headings, as `h1 Title`, in document order. */
  headings: string[];
  /** How many shown elements the page has of each landmark. */
  landmarks: { banner: number; main: number; contentinfo: number };
}

/**
 * Reads `PageInspection` off the page once nothing on it moves, since a sheet still sliding stands
 * nowhere it stays. It scrolls the page, and leaves it at the top.
 */
export async function inspectPage(page: Page): Promise<PageInspection> {
  await waitForMotionEnd(page);

  return page.evaluate(() => {
    const TARGET_PX = 24;
    // A glyph's own box may stand a pixel past the line box that holds it.
    const SLACK_PX = 1.5;
    const CONTROL_SELECTOR =
      'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex="0"]';

    /** Whether a visitor sees `element`: laid out, not hidden, and not kept for screen readers. */
    function isShown(element: Element): boolean {
      if (
        !element.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        })
      ) {
        return false;
      }
      for (
        let current: Element | null = element;
        current !== null;
        current = current.parentElement
      ) {
        if (
          current.getAttribute("aria-hidden") === "true" ||
          getComputedStyle(current).clipPath === "inset(50%)"
        ) {
          return false;
        }
      }
      const box = element.getBoundingClientRect();
      return box.width > 1 && box.height > 1;
    }

    function nameOf(element: Element): string {
      const words =
        element.getAttribute("aria-label") ??
        element.textContent?.trim().replaceAll(/\s+/g, " ").slice(0, 50);
      return `<${element.tagName.toLowerCase()}> ${JSON.stringify(words)}`;
    }

    function scrollsSideways(element: Element): boolean {
      return ["auto", "scroll"].includes(getComputedStyle(element).overflowX);
    }

    /** What is wrong with where `text`'s glyphs stand, or null. */
    function textFaultOf(text: Text): string | null {
      const range = document.createRange();
      range.selectNodeContents(text);
      const box = range.getBoundingClientRect();
      if (box.width <= 1 || box.height <= 1) {
        return null;
      }
      for (
        let ancestor = text.parentElement;
        ancestor !== null && ancestor !== document.body;
        ancestor = ancestor.parentElement
      ) {
        const style = getComputedStyle(ancestor);
        if (
          style.textOverflow === "ellipsis" ||
          style.webkitLineClamp !== "none"
        ) {
          return null;
        }
        const frame = ancestor.getBoundingClientRect();
        const cutX = Math.max(frame.left - box.left, box.right - frame.right);
        // A tight line's descenders may leave its box: only a cut a reader would see counts.
        const cutY = Math.max(frame.top - box.top, box.bottom - frame.bottom);
        if (["hidden", "clip"].includes(style.overflowX) && cutX > SLACK_PX) {
          return `cut off by ${Math.round(cutX)} px across`;
        }
        if (
          ["hidden", "clip"].includes(style.overflowY) &&
          cutY > Math.max(SLACK_PX, parseFloat(style.fontSize) * 0.25)
        ) {
          return `cut off by ${Math.round(cutY)} px down`;
        }
        if (scrollsSideways(ancestor)) {
          const isCut = cutX > SLACK_PX;
          return isCut ? "needs a sideways scroll inside its box" : null;
        }
      }
      const past = Math.max(
        -box.left,
        box.right - document.documentElement.clientWidth
      );
      return past > SLACK_PX
        ? `runs ${Math.round(past)} px past the window's side`
        : null;
    }

    function lostTextOf(): string[] {
      const faults: string[] = [];
      const walker = document.createTreeWalker(
        document.body,
        NodeFilter.SHOW_TEXT
      );
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        const parent = node.parentElement;
        if (
          !(node instanceof Text) ||
          parent === null ||
          node.data.trim() === "" ||
          !isShown(parent)
        ) {
          continue;
        }
        const fault = textFaultOf(node);
        if (fault !== null) {
          faults.push(`${nameOf(parent)}: ${fault}`);
        }
      }
      return faults;
    }

    /** Whether a press at `element`'s middle reaches it, its label or something inside it. */
    function isReachable(element: Element): boolean {
      const label = element.closest("label");
      return [...element.getClientRects()].some((box) => {
        const hit = document.elementFromPoint(
          box.left + box.width / 2,
          box.top + box.height / 2
        );
        return (
          hit !== null &&
          (element.contains(hit) ||
            hit.contains(element) ||
            label?.contains(hit) === true ||
            // Two range inputs share one track and take presses on their thumbs alone.
            (element.matches('[type="range"]') &&
              element.parentElement?.contains(hit) === true))
        );
      });
    }

    function coveredControlsOf(controls: Element[]): string[] {
      return controls
        .filter(
          (control) =>
            !(["center", "start", "end"] as const).some((block) => {
              control.scrollIntoView({ block, behavior: "instant" });
              return isReachable(control);
            })
        )
        .map(nameOf);
    }

    /** Whether `control` is a link or button in a run of text, whose size is the line's. */
    function isInSentence(control: Element): boolean {
      const parent = control.parentElement;
      return (
        parent !== null &&
        getComputedStyle(control).display === "inline" &&
        [...parent.childNodes].some(
          (node) => node instanceof Text && node.data.trim() !== ""
        )
      );
    }

    /** The nearest box around `element` that scrolls down, which cuts off what is past its edge. */
    function scrollerOf(element: Element): Element | null {
      for (
        let ancestor = element.parentElement;
        ancestor !== null && ancestor !== document.body;
        ancestor = ancestor.parentElement
      ) {
        if (["auto", "scroll"].includes(getComputedStyle(ancestor).overflowY)) {
          return ancestor;
        }
      }
      return null;
    }

    /** Whether some of `element` shows in every box that scrolls around it, as they stand now. */
    function isInScrollers(element: Element): boolean {
      const { top, bottom } = element.getBoundingClientRect();
      for (
        let scroller = scrollerOf(element);
        scroller !== null;
        scroller = scrollerOf(scroller)
      ) {
        const frame = scroller.getBoundingClientRect();
        if (bottom <= frame.top || top >= frame.bottom) {
          return false;
        }
      }
      return true;
    }

    function smallTargetsOf(controls: Element[]): string[] {
      const targets = controls.map((control) => {
        const target = control.closest("label") ?? control;
        const box = target.getBoundingClientRect();
        return {
          control,
          scroller: scrollerOf(target),
          isInView: isInScrollers(target),
          box,
          isSmall: box.width < TARGET_PX - 0.5 || box.height < TARGET_PX - 0.5,
          x: box.left + box.width / 2,
          y: box.top + box.height / 2,
        };
      });

      return targets
        .filter((target) => {
          if (!target.isSmall || isInSentence(target.control)) {
            return false;
          }
          // One under what stays in place over the page, such as a sheet, takes no press there.
          const isInWindow = target.y >= 0 && target.y < window.innerHeight;
          if (isInWindow && !isReachable(target.control)) {
            return false;
          }
          // Spaced: a 24 px circle on its middle meets no other target, nor a small one's circle.
          return targets.some((other) => {
            if (
              other === target ||
              other.control.contains(target.control) ||
              target.control.contains(other.control) ||
              // One scrolled out of its own box is not where its place says to one outside it.
              (other.scroller !== target.scroller &&
                !(other.isInView && target.isInView))
            ) {
              return false;
            }
            const toBox = Math.hypot(
              Math.max(
                other.box.left - target.x,
                target.x - other.box.right,
                0
              ),
              Math.max(other.box.top - target.y, target.y - other.box.bottom, 0)
            );
            const toMiddle = Math.hypot(other.x - target.x, other.y - target.y);
            return (
              toBox < TARGET_PX / 2 || (other.isSmall && toMiddle < TARGET_PX)
            );
          });
        })
        .map(
          ({ control, box }) =>
            `${nameOf(control)}: ${Math.round(box.width)} by ${Math.round(box.height)} px`
        );
    }

    function shownCount(selector: string): number {
      return [...document.querySelectorAll(selector)].filter(isShown).length;
    }

    // A modal dialog blocks the page behind it, so only its own controls are to be reached. Of two,
    // the later in the page is the one opened from the other.
    const modal = [...document.querySelectorAll("dialog:modal")].at(-1);
    const controls = [
      ...(modal ?? document).querySelectorAll(CONTROL_SELECTOR),
    ].filter(
      (control) => isShown(control) && !control.matches('[tabindex="-1"]')
    );
    const root = document.documentElement;
    const inspection = {
      sidewaysOverflowPx: root.scrollWidth - root.clientWidth,
      lostText: lostTextOf(),
      smallTargets: smallTargetsOf(controls),
      coveredControls: coveredControlsOf(controls),
      headings: [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")]
        .filter((heading) => heading.checkVisibility())
        .map(
          (heading) =>
            `${heading.tagName.toLowerCase()} ${heading.textContent?.trim()}`
        ),
      landmarks: {
        banner: shownCount("body > header, body > * > header"),
        main: shownCount("main"),
        contentinfo: shownCount("body > footer, body > * > footer"),
      },
    };
    window.scrollTo({ top: 0, behavior: "instant" });
    return inspection;
  });
}

/**
 * Each pair of neighbouring blocks drawn over one another, and each drawn past the window's side,
 * as a line naming them. It reads what is drawn, not the boxes that hold it, so content spilling
 * out of a box squeezed too small counts, and it reads placeholders kept from screen readers too.
 */
export async function blockFaultsOf(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    // Rounding, and a tight line whose glyphs reach past its box.
    const SLACK_PX = 4;

    function isPainted(element: Element): boolean {
      const { backgroundColor, borderBottomWidth, borderBottomStyle } =
        getComputedStyle(element);
      return (
        backgroundColor !== "rgba(0, 0, 0, 0)" ||
        (borderBottomStyle !== "none" && borderBottomWidth !== "0px") ||
        element.matches("img, canvas, svg, input, select") ||
        [...element.childNodes].some(
          (node) => node instanceof Text && node.data.trim() !== ""
        )
      );
    }

    /** Whether `element` stands in the page's flow, where nothing may lie over it. */
    function isInFlow(element: Element): boolean {
      const style = getComputedStyle(element);
      return (
        !["absolute", "fixed", "sticky"].includes(style.position) &&
        !["none", "inline"].includes(style.display) &&
        style.visibility === "visible" &&
        style.opacity !== "0"
      );
    }

    /**
     * The boxes that `element` and what is in it draw. A select draws itself, not its options, and
     * a box that scrolls draws nothing past its own top and bottom.
     */
    function drawnBoxesOf(element: Element): DOMRect[] {
      const inside = element.matches("select, svg")
        ? []
        : [...element.children].filter(isInFlow).flatMap(drawnBoxesOf);
      const own = isPainted(element) ? [element.getBoundingClientRect()] : [];
      const { overflowY } = getComputedStyle(element);
      const frame = element.getBoundingClientRect();
      const shown = ["auto", "scroll"].includes(overflowY)
        ? inside.map((box) => {
            const top = Math.max(box.top, frame.top);
            const bottom = Math.min(box.bottom, frame.bottom);
            return new DOMRect(
              box.left,
              top,
              box.width,
              Math.max(0, bottom - top)
            );
          })
        : inside;
      return [...own, ...shown].filter(
        ({ width, height }) => width > 0 && height > 0
      );
    }

    /** How far `first` and `second` lie over one another, along the shorter side. */
    function overlapOf(first: DOMRect, second: DOMRect): number {
      return Math.min(
        Math.min(first.right, second.right) - Math.max(first.left, second.left),
        Math.min(first.bottom, second.bottom) - Math.max(first.top, second.top)
      );
    }

    function nameOf(element: Element): string {
      const words = element.textContent?.trim().replaceAll(/\s+/g, " ");
      return `<${element.tagName.toLowerCase()} class="${element.className}"> ${JSON.stringify(words?.slice(0, 30))}`;
    }

    const windowWidth = document.documentElement.clientWidth;
    const faults: string[] = [];
    for (const parent of document.querySelectorAll("body, body *")) {
      if (!parent.checkVisibility() || parent.closest("svg, select") !== null) {
        continue;
      }
      const blocks = [...parent.children]
        .filter(isInFlow)
        .map((element) => ({ element, boxes: drawnBoxesOf(element) }));
      for (const [index, { element, boxes }] of blocks.entries()) {
        if (
          boxes.some(
            ({ left, right }) =>
              left < -SLACK_PX || right > windowWidth + SLACK_PX
          )
        ) {
          faults.push(`${nameOf(element)} is drawn past the window's side`);
        }
        for (const other of blocks.slice(index + 1)) {
          const overlap = Math.max(
            0,
            ...boxes.flatMap((box) =>
              other.boxes.map((otherBox) => overlapOf(box, otherBox))
            )
          );
          if (overlap > SLACK_PX) {
            faults.push(
              `${nameOf(element)} lies ${Math.round(overlap)} px over ${nameOf(other.element)}`
            );
          }
        }
      }
    }
    return faults;
  });
}
