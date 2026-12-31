// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { getByRole } from "@testing-library/dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const { SiteFooter } = await import("./SiteFooter.component");

let container: HTMLDivElement;
let root: Root;

beforeEach(async () => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await act(async () => {
    root.render(<SiteFooter />);
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

describe("SiteFooter", () => {
  it("links the Powered by BGG logo to BGG and says Meeplewall is not affiliated with it", () => {
    const logos = container.querySelectorAll('img[alt="Powered by BGG"]');

    expect(logos).toHaveLength(2);
    for (const logo of logos) {
      expect(logo.closest("a")?.getAttribute("href")).toBe(
        "https://boardgamegeek.com"
      );
      expect(logo.closest("a")?.getAttribute("target")).toBe("_blank");
    }
    expect(container.textContent).toContain(
      "Meeplewall is an independent fan project, not affiliated with or endorsed by BoardGameGeek."
    );
  });

  it("links the source code at github.com/themetalfleece/meeplewall", () => {
    expect(
      getByRole(container, "link", {
        name: /^Source code\s*\(opens in a new tab\)$/,
      }).getAttribute("href")
    ).toBe("https://github.com/themetalfleece/meeplewall");
  });
});
