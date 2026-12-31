// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LinkExternal } from "./LinkExternal.component";

function render(markup: string): HTMLAnchorElement {
  const container = document.createElement("div");
  container.innerHTML = markup;
  const link = container.querySelector("a");
  if (link === null) {
    throw new Error("No link was rendered");
  }

  return link;
}

describe("LinkExternal", () => {
  it("opens another site in a new tab that cannot reach back, and says so", () => {
    const link = render(
      renderToStaticMarkup(
        <LinkExternal href="https://example.com">Example</LinkExternal>
      )
    );

    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(link.textContent).toBe("Example\u00a0");
    const icon = link.querySelector('svg[role="img"]');
    expect(icon?.getAttribute("aria-label")).toBe("(opens in a new tab)");
    expect(icon?.getAttribute("aria-hidden")).not.toBe("true");
  });

  it("keeps a logo without the icon, and still says it opens a new tab", () => {
    const link = render(
      renderToStaticMarkup(
        <LinkExternal href="https://example.com" hasIcon={false}>
          Logo
        </LinkExternal>
      )
    );

    expect(link.querySelector("svg")).toBeNull();
    expect(link.textContent).toBe("Logo (opens in a new tab)");
  });
});
