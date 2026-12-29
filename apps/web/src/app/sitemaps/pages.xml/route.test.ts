// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ getCollectionList: vi.fn() }));

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  io: () => Promise.resolve(),
}));
vi.mock("next/server", () => ({ connection: () => Promise.resolve() }));
vi.mock("@meeplewall/db/repositories/collections", () => ({
  getCollectionList: mocks.getCollectionList,
}));
vi.mock("@/lib/server/services", () => ({ getDatabase: () => "database" }));
vi.mock("@/lib/collection/curated-collections", () => ({
  CURATED_COLLECTIONS: [
    { username: "Shelved Owner", blurb: "A shelved base game." },
    { username: "nothing-shelved", blurb: "Nothing on a shelf, so noindex." },
  ],
}));

const { GET } = await import("./route");

const NO_FLAGS = {
  owned: false,
  preordered: false,
  wishlist: false,
  wantToBuy: false,
  wantToPlay: false,
  wantInTrade: false,
  forTrade: false,
  previouslyOwned: false,
};

/** The `loc` of each page the sitemap lists, failing the test when it is not well formed. */
async function listedPages(response: Response): Promise<string[]> {
  const document = new DOMParser().parseFromString(
    await response.text(),
    "application/xml"
  );
  expect(document.getElementsByTagName("parsererror")).toHaveLength(0);
  expect(document.documentElement.tagName).toBe("urlset");

  return [...document.querySelectorAll("url > loc")].map(
    (loc) => loc.textContent
  );
}

beforeEach(() => {
  vi.stubEnv("SITE_URL", "https://meeplewall.com");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("GET /sitemaps/pages.xml", () => {
  it("lists the home page and each curated collection with a base game on a shelf, at its canonical address", async () => {
    mocks.getCollectionList.mockImplementation(
      (_database: unknown, { username }: { username: string }) =>
        Promise.resolve({
          user: { bggUsername: username },
          items: [
            {
              item: { ...NO_FLAGS, owned: username === "Shelved Owner" },
              game: { id: 13, type: "base_game", name: "CATAN" },
            },
          ],
        })
    );

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await listedPages(response)).toEqual([
      "https://meeplewall.com/",
      "https://meeplewall.com/u/Shelved%20Owner",
    ]);
  });

  it("answers 503 with Retry-After, never a shorter list, when the database cannot be read", async () => {
    mocks.getCollectionList.mockRejectedValue(new Error("connection refused"));

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("120");
    expect(await response.text()).not.toContain("urlset");
  });
});
