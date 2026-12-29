import { describe, expect, it } from "vitest";
import { pageMetadata } from "./metadata";

describe("pageMetadata", () => {
  it("copies the canonical to og:url and the title and description into both cards, with the site name", () => {
    expect(
      pageMetadata({
        title: "CATAN",
        description: "Trade and build.",
        canonical: "/g/13-catan",
      })
    ).toEqual({
      title: "CATAN",
      description: "Trade and build.",
      alternates: { canonical: "/g/13-catan" },
      openGraph: {
        title: "CATAN",
        description: "Trade and build.",
        url: "/g/13-catan",
        siteName: "Meeplewall",
        type: "website",
      },
      twitter: {
        card: "summary_large_image",
        title: "CATAN",
        description: "Trade and build.",
      },
    });
  });

  it("sets no robots and no images, leaving the layout's robots and the route's image files in force", () => {
    const metadata = pageMetadata({
      title: "alice's collection",
      description: "alice's board game collection from BoardGameGeek.",
      canonical: "/u/alice",
    });

    expect(metadata).not.toHaveProperty("robots");
    expect(metadata.openGraph).not.toHaveProperty("images");
    expect(metadata.twitter).not.toHaveProperty("images");
  });
});
