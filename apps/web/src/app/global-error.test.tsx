// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { BGG_NOTICE } from "@/lib/config/brand";

vi.mock("@meeplewall/ui/Theme/fonts", () => ({ fontVariables: "fonts" }));
vi.mock("@/lib/errors/logger.client", () => ({ logError: vi.fn() }));

const { default: GlobalError } = await import("./global-error");

describe("GlobalError", () => {
  it("is a whole document with the site's error page, one noindex, a link home and the footer's BGG credit", () => {
    const page = new DOMParser().parseFromString(
      renderToStaticMarkup(
        <GlobalError error={new Error("layout failed")} retry={vi.fn()} />
      ),
      "text/html"
    );

    expect(page.documentElement.lang).toBe("en");
    expect(page.title).toBe("Something went wrong | Meeplewall");
    const robots = page.querySelectorAll('meta[name="robots"]');
    expect(robots).toHaveLength(1);
    expect(robots[0]?.getAttribute("content")).toBe("noindex");
    const main = page.querySelector("main");
    expect(main?.querySelector("h1")?.textContent).toBe("Something went wrong");
    expect(main?.textContent).toContain("This page could not be shown.");
    expect(main?.querySelector("button")?.textContent).toBe("Try again");
    expect(main?.querySelector('a[href="/"]')?.textContent).toBe(
      "Back to the home page"
    );
    const footer = page.querySelector("footer");
    expect(
      footer
        ?.querySelector('img[alt="Powered by BGG"]')
        ?.closest("a")
        ?.getAttribute("href")
    ).toBe("https://boardgamegeek.com");
    expect(footer?.textContent).toContain(BGG_NOTICE);
  });
});
