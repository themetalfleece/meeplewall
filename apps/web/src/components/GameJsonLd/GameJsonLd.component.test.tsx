// @vitest-environment jsdom
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameJsonLd } from "./GameJsonLd.component";
import type { JsonLdGame } from "./GameJsonLd.types";

const GAME: JsonLdGame = {
  bggId: 13,
  name: "CATAN",
  year: 1995,
  description: "Settle the island. </script><img src=x onerror=alert(1)>",
  players: { min: 3, max: 4 },
  playTime: { min: 60, max: 120 },
  categories: [],
  designers: [],
  publishers: [],
  images: { processedCoverUrl: null },
};

/** The document the component's markup parses to, as a browser reads the served HTML. */
function documentOf(game: JsonLdGame): Document {
  const markup = renderToStaticMarkup(<GameJsonLd game={game} />);

  return new DOMParser().parseFromString(
    `<!DOCTYPE html><html><head></head><body>${markup}</body></html>`,
    "text/html"
  );
}

beforeEach(() => {
  vi.stubEnv("SITE_URL", "https://meeplewall.com");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("GameJsonLd", () => {
  it("renders one JSON-LD script whose text parses, holding a description with a closing script tag whole", () => {
    const document = documentOf(GAME);
    const scripts = document.querySelectorAll("script");

    expect(scripts).toHaveLength(1);
    expect(scripts[0]?.type).toBe("application/ld+json");
    expect(document.querySelector("img")).toBeNull();
    expect(JSON.parse(scripts[0]?.textContent ?? "")).toMatchObject({
      "@type": "BoardGame",
      description: GAME.description,
    });
  });

  it("gives the game's canonical /g/ address on the configured origin as its url", () => {
    const script = documentOf(GAME).querySelector("script");

    expect(JSON.parse(script?.textContent ?? "")).toMatchObject({
      url: "https://meeplewall.com/g/13-catan",
    });
  });
});
