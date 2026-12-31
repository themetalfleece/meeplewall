import { describe, expect, it } from "vitest";
import { BGG_NOTICE } from "@/lib/config/brand";
import { unavailableResponse } from "./unavailable-page";

describe("unavailableResponse", () => {
  it("answers 503 with Retry-After, never cached, as an HTML page", () => {
    const response = unavailableResponse();

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("120");
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(response.headers.get("Content-Type")).toBe(
      "text/html; charset=utf-8"
    );
  });

  it("says the page cannot be shown right now, with one noindex, a way home and the BGG credit", async () => {
    const html = await unavailableResponse().text();

    expect(html.match(/<meta name="robots"[^>]*>/g)).toEqual([
      '<meta name="robots" content="noindex">',
    ]);
    expect(html).toContain("<h1>Something went wrong</h1>");
    expect(html).toContain(
      "<p>This page cannot be shown right now. Try again in a few minutes.</p>"
    );
    expect(html).toContain('<a href="/">Back to the home page</a>');
    expect(html).toContain(
      '<a href="https://boardgamegeek.com" target="_blank" rel="noopener noreferrer" aria-label="Powered by BGG (opens in a new tab)">'
    );
    expect(html).toContain('alt="Powered by BGG"');
    expect(html).toContain(`<p>${BGG_NOTICE}</p>`);
  });
});
