import { describe, expect, it } from "vitest";
import {
  boardGameLd,
  JSON_LD_PUBLISHER_LIMIT,
  serialiseJsonLd,
} from "./GameJsonLd.data";
import type { JsonLdGame } from "./GameJsonLd.types";

const CANONICAL_URL = "https://meeplewall.com/g/13-catan";

const CATAN: JsonLdGame = {
  bggId: 13,
  name: "CATAN",
  year: 1995,
  description: "Trade, build and settle.\n\n- Roll dice\n- Collect resources",
  players: { min: 3, max: 4 },
  playTime: { min: 60, max: 120 },
  categories: ["Economic", "Negotiation"],
  designers: [{ id: 11, name: "Klaus Teuber" }],
  publishers: [
    { id: 37, name: "KOSMOS" },
    { id: 4, name: "Mayfair Games" },
  ],
  images: {
    processedCoverUrl: "https://images.example.com/covers/13.webp",
  },
};

/** A game BGG gave nothing but its name for. */
const BARE: JsonLdGame = {
  bggId: 99,
  name: "Bare",
  year: null,
  description: null,
  players: { min: null, max: null },
  playTime: { min: null, max: null },
  categories: [],
  designers: [],
  publishers: [],
  images: { processedCoverUrl: null },
};

/** The block as a reader receives it: serialised, then parsed back. */
function parsedLd(game: JsonLdGame): unknown {
  return JSON.parse(
    serialiseJsonLd(boardGameLd({ game, canonicalUrl: CANONICAL_URL }))
  );
}

describe("boardGameLd", () => {
  it("maps every field of a stored game to its schema.org BoardGame property", () => {
    expect(parsedLd(CATAN)).toEqual({
      "@context": "https://schema.org",
      "@type": "BoardGame",
      name: "CATAN",
      url: CANONICAL_URL,
      image: "https://images.example.com/covers/13.webp",
      description: "Trade, build and settle. Roll dice Collect resources",
      numberOfPlayers: {
        "@type": "QuantitativeValue",
        minValue: 3,
        maxValue: 4,
      },
      timeRequired: "PT120M",
      datePublished: "1995",
      author: [
        {
          "@type": "Person",
          name: "Klaus Teuber",
          sameAs: "https://boardgamegeek.com/boardgamedesigner/11",
        },
      ],
      publisher: [
        {
          "@type": "Organization",
          name: "KOSMOS",
          sameAs: "https://boardgamegeek.com/boardgamepublisher/37",
        },
        {
          "@type": "Organization",
          name: "Mayfair Games",
          sameAs: "https://boardgamegeek.com/boardgamepublisher/4",
        },
      ],
      genre: ["Economic", "Negotiation"],
      sameAs: "https://boardgamegeek.com/boardgame/13",
    });
  });

  it("leaves out every field a game has no data for, keeping its name, address and BGG page", () => {
    expect(parsedLd(BARE)).toEqual({
      "@context": "https://schema.org",
      "@type": "BoardGame",
      name: "Bare",
      url: CANONICAL_URL,
      sameAs: "https://boardgamegeek.com/boardgame/99",
    });
  });

  it("leaves out the counts, time and year BGG stores as zero, and a description with no text", () => {
    expect(
      parsedLd({
        ...BARE,
        year: 0,
        description: "  \n\n ",
        players: { min: 0, max: 0 },
        playTime: { min: 0, max: 0 },
      })
    ).toEqual(parsedLd(BARE));
  });

  it("gives the one end of the player range BGG states", () => {
    expect(parsedLd({ ...BARE, players: { min: 2, max: null } })).toMatchObject(
      {
        numberOfPlayers: { "@type": "QuantitativeValue", minValue: 2 },
      }
    );
    expect(parsedLd({ ...BARE, players: { min: 0, max: 6 } })).toMatchObject({
      numberOfPlayers: { "@type": "QuantitativeValue", maxValue: 6 },
    });
  });

  it("orders a player range BGG stores backwards, as the page shows it", () => {
    expect(parsedLd({ ...BARE, players: { min: 6, max: 2 } })).toMatchObject({
      numberOfPlayers: {
        "@type": "QuantitativeValue",
        minValue: 2,
        maxValue: 6,
      },
    });
  });

  it("takes the longer end of the play time, the minimum when BGG gives no maximum", () => {
    expect(
      parsedLd({ ...BARE, playTime: { min: 45, max: null } })
    ).toMatchObject({ timeRequired: "PT45M" });
    expect(parsedLd({ ...BARE, playTime: { min: 90, max: 30 } })).toMatchObject(
      { timeRequired: "PT90M" }
    );
  });

  it("leaves out BGG's placeholder credits, and the author and publisher when they are all there is", () => {
    const placeholders = parsedLd({
      ...BARE,
      designers: [{ id: 3, name: "(Uncredited)" }],
      publishers: [{ id: 18_852, name: "(Self-Published)" }],
    });

    expect(placeholders).not.toHaveProperty("author");
    expect(placeholders).not.toHaveProperty("publisher");
    expect(
      parsedLd({
        ...BARE,
        designers: [
          { id: 3, name: "(Uncredited)" },
          { id: 11, name: "Klaus Teuber (designer)" },
        ],
        publishers: [
          { id: 2, name: "(Unknown)" },
          { id: 171, name: "(Public Domain)" },
          { id: 37, name: "KOSMOS" },
        ],
      })
    ).toMatchObject({
      author: [{ name: "Klaus Teuber (designer)" }],
      publisher: [{ name: "KOSMOS" }],
    });
  });

  it("counts the publisher limit over real publishers only", () => {
    const publishers = [
      { id: 1, name: "(Web published)" },
      ...Array.from({ length: 6 }, (_, index) => ({
        id: index + 10,
        name: `Publisher ${index + 1}`,
      })),
    ];

    expect(
      boardGameLd({
        game: { ...BARE, publishers },
        canonicalUrl: CANONICAL_URL,
      }).publisher
    ).toHaveLength(JSON_LD_PUBLISHER_LIMIT);
  });

  it("writes a year as four digits and leaves out one before the common era", () => {
    expect(parsedLd({ ...BARE, year: 762 })).toMatchObject({
      datePublished: "0762",
    });
    expect(parsedLd({ ...BARE, year: -2200 })).not.toHaveProperty(
      "datePublished"
    );
  });

  it("names the first publishers BGG lists, up to the limit", () => {
    const publishers = Array.from({ length: 8 }, (_, index) => ({
      id: index + 1,
      name: `Publisher ${index + 1}`,
    }));

    expect(
      boardGameLd({
        game: { ...BARE, publishers },
        canonicalUrl: CANONICAL_URL,
      }).publisher?.map((publisher) => publisher.name)
    ).toEqual(
      publishers
        .slice(0, JSON_LD_PUBLISHER_LIMIT)
        .map((publisher) => publisher.name)
    );
    expect(JSON_LD_PUBLISHER_LIMIT).toBe(5);
  });

  it("never marks up a rating, an artist or an expansion", () => {
    const keys = Object.keys(
      boardGameLd({ game: CATAN, canonicalUrl: CANONICAL_URL })
    );

    expect(keys).not.toContain("aggregateRating");
    expect(keys).not.toContain("illustrator");
    expect(keys).not.toContain("hasPart");
  });
});

describe("serialiseJsonLd", () => {
  const hostile = "Ends here </script><script>alert(1)</script> <!-- a comment";

  it("escapes a description holding a closing script tag, so it cannot close the element, and reads back as written", () => {
    const serialised = serialiseJsonLd(
      boardGameLd({
        game: { ...BARE, description: hostile },
        canonicalUrl: CANONICAL_URL,
      })
    );

    expect(serialised).not.toContain("<");
    expect(serialised).toContain("\\u003c/script>");
    expect(JSON.parse(serialised)).toMatchObject({ description: hostile });
  });

  it("escapes the line and paragraph separators, which end a line in JavaScript, and reads them back", () => {
    const name = "One\u2028Two\u2029Three <b>";
    const serialised = serialiseJsonLd(
      boardGameLd({ game: { ...BARE, name }, canonicalUrl: CANONICAL_URL })
    );

    expect(serialised).not.toMatch(/[<\u2028\u2029]/);
    expect(serialised).toContain("One\\u2028Two\\u2029Three \\u003cb>");
    expect(JSON.parse(serialised)).toMatchObject({ name });
  });
});
