// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  cacheLife: vi.fn(),
  countGames: vi.fn(),
}));

vi.mock("next/cache", () => ({
  cacheLife: mocks.cacheLife,
  cacheTag: vi.fn(),
  io: () => Promise.resolve(),
}));
vi.mock("next/server", () => ({ connection: () => Promise.resolve() }));
vi.mock("@meeplewall/db/repositories/games", () => ({
  countGames: mocks.countGames,
  listGameAddressPage: vi.fn(),
}));
vi.mock("@/lib/server/services", () => ({ getDatabase: () => "database" }));

const { GET } = await import("./route");

/** The `loc` of each sitemap the index names, failing the test when it is not well formed. */
async function indexedFiles(response: Response): Promise<string[]> {
  const document = new DOMParser().parseFromString(
    await response.text(),
    "application/xml"
  );
  expect(document.getElementsByTagName("parsererror")).toHaveLength(0);
  expect(document.documentElement.tagName).toBe("sitemapindex");

  return [...document.querySelectorAll("sitemap > loc")].map(
    (loc) => loc.textContent
  );
}

const PAGES_FILE = "https://meeplewall.com/sitemaps/pages.xml";

function gamesFile(page: number): string {
  return `https://meeplewall.com/sitemaps/games/${page}.xml`;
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

describe("GET /sitemap.xml", () => {
  it.each([
    [0, [PAGES_FILE]],
    [1, [PAGES_FILE, gamesFile(1)]],
    [45_000, [PAGES_FILE, gamesFile(1)]],
    [45_001, [PAGES_FILE, gamesFile(1), gamesFile(2)]],
  ])(
    "names the pages file and a game file per 45,000 games for %i stored games, at absolute addresses",
    async (gameCount, files) => {
      mocks.countGames.mockResolvedValue(gameCount);

      const response = await GET();

      expect(response.status).toBe(200);
      expect(response.headers.get("Content-Type")).toBe(
        "application/xml; charset=utf-8"
      );
      expect(await indexedFiles(response)).toEqual(files);
    }
  );

  it("answers 503 with Retry-After, never an index, when the database cannot be read", async () => {
    mocks.countGames.mockRejectedValue(new Error("connection refused"));

    const response = await GET();

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("120");
    expect(await response.text()).not.toContain("sitemapindex");
    expect(mocks.cacheLife).toHaveBeenCalledWith({
      stale: 0,
      revalidate: 0,
      expire: 0,
    });
  });
});
