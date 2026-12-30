import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BggAddressHint } from "./BggAddressHint.component";

describe("BggAddressHint", () => {
  it("says to put the site's own host in place of BGG's, and shows it on a profile's address", () => {
    const markup = renderToStaticMarkup(
      <BggAddressHint siteHost="shelf.example" />
    );

    expect(markup).toContain(
      "Replace boardgamegeek.com with shelf.example in the address to open it here."
    );
    expect(markup.replace(/<[^>]+>/g, "")).toContain(
      "boardgamegeek.com shelf.example/profile/username"
    );
  });
});
