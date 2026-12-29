// @vitest-environment jsdom

import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CollectionNavSkeleton } from "./CollectionNavSkeleton.component";
import { CollectionPagerSkeleton } from "./CollectionPagerSkeleton.component";

const { default: styles } = await import("./CollectionNav.module.css");
const { default: skeletonStyles } = await import(
  "./CollectionNavSkeleton.module.css"
);

function renderSkeleton(skeletonElement: ReactElement): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(skeletonElement);
  const skeleton = container.firstElementChild;
  if (!(skeleton instanceof HTMLElement)) {
    throw new Error("Nothing was rendered");
  }

  return skeleton;
}

/** The nav's own class an element wears, by its name in the module. */
function wears(element: Element | null | undefined, name: string): boolean {
  const className = styles[name];
  return (
    className !== undefined && element?.classList.contains(className) === true
  );
}

describe("CollectionNavSkeleton", () => {
  it("lays out only the back link and a badge row in the nav's own classes, as every game's nav has", () => {
    const skeleton = renderSkeleton(<CollectionNavSkeleton />);
    const [back, badgeSlot, ...rest] = [...skeleton.children];

    expect(wears(skeleton, "nav")).toBe(true);
    expect(wears(back, "back")).toBe(true);
    expect(wears(badgeSlot, "badgeSlot")).toBe(true);
    expect(badgeSlot?.firstElementChild?.tagName).toBe("UL");
    expect(rest).toEqual([]);
  });

  it("lays out the pager's position line and both neighbour cards in the nav's own classes", () => {
    const skeleton = renderSkeleton(<CollectionPagerSkeleton />);
    const [position, neighbours, ...rest] = [...skeleton.children];

    expect(wears(skeleton, "nav")).toBe(true);
    expect(wears(position, "position")).toBe(true);
    expect(wears(neighbours, "neighbours")).toBe(true);
    expect(rest).toEqual([]);
    const cards = [...(neighbours?.children ?? [])];
    expect(cards.map((card) => wears(card, "neighbour"))).toEqual([true, true]);
    expect(cards.map((card) => card.getAttribute("data-direction"))).toEqual([
      "previous",
      "next",
    ]);
    for (const card of cards) {
      expect(wears(card.children[0], "direction")).toBe(true);
      expect(wears(card.children[1], "neighbourName")).toBe(true);
    }
  });

  it("carries no text in its HTML, hidden from assistive technology and holding no link or heading", () => {
    for (const skeletonElement of [
      <CollectionNavSkeleton key="nav" />,
      <CollectionPagerSkeleton key="pager" />,
    ]) {
      const skeleton = renderSkeleton(skeletonElement);

      expect(skeleton.getAttribute("aria-hidden")).toBe("true");
      expect(skeleton.querySelector("a, h1, h2, h3")).toBeNull();
      expect(skeleton.textContent).toBe("");
    }
  });

  it("draws every line's filler from the stylesheet, the back link's words as the real link shows them", () => {
    // jsdom's URL replaces Node's, so the path is joined rather than resolved from the module's URL.
    const css = readFileSync(
      join(import.meta.dirname, "CollectionNavSkeleton.module.css"),
      "utf8"
    );

    for (const filler of [
      "back",
      "position",
      "badge",
      "previous",
      "next",
      "neighbourName",
    ]) {
      expect(skeletonStyles[filler]).toBeDefined();
      expect(css).toMatch(
        new RegExp(`\\.${filler}::before \\{\\n  content: "`)
      );
    }
    expect(css).toContain('content: "Back to someone');
  });

  it("sizes the badge row's slot as one badge: its line at the badge's font size and its block padding", () => {
    const navCss = readFileSync(
      join(import.meta.dirname, "CollectionNav.module.css"),
      "utf8"
    );
    const badgeCss = readFileSync(
      join(import.meta.dirname, "..", "Badges", "Badges.module.css"),
      "utf8"
    );
    const badgeRule = /\n\.badge \{([^}]*)\}/.exec(badgeCss)?.[1] ?? "";
    const slotRule = /\n\.badgeSlot \{([^}]*)\}/.exec(navCss)?.[1] ?? "";
    const padding = /padding: (\S+) /.exec(badgeRule)?.[1];
    const fontSize = /font-size: ([^;]+);/.exec(badgeRule)?.[1];

    expect(padding).toBeDefined();
    expect(fontSize).toBeDefined();
    expect(slotRule).toContain(`min-block-size: calc(1lh + 2 * ${padding});`);
    expect(slotRule).toContain(`font-size: ${fontSize};`);
  });
});
