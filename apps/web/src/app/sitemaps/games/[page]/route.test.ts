// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  countGames: vi.fn(),
  listGameAddressPage: vi.fn(),
}));

vi.mock("next/cache", () => ({
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
  io: () => Promise.resolve(),
}));
vi.mock("next/server", () => ({ connection: () => Promise.resolve() }));
vi.mock("@meeplewall/db/repositories/games", () => ({
  countGames: mocks.countGames,
  listGameAddressPage: mocks.listGameAddressPage,
}));
vi.mock("@/lib/server/services", () => ({ getDatabase: () => "database" }));

const { GET } = await import("./route");

function getFile(fileName: string): Promise<Response> {
  return GET(new Request(`https://meeplewall.com/sitemaps/games/${fileName}`), {
    params: Promise.resolve({ page: fileName }),
  });
}

/** The `loc` of each page the sitemap lists, failing the test when it is not well formed. */
async function listedPages(response: Response): Promise<string[]> {
  const xml = await response.text();
  const document = new DOMParser().parseFromString(xml, "application/xml");
  expect(document.getElementsByTagName("parsererror")).toHaveLength(0);
  expect(document.documentElement.tagName).toBe("urlset");
  expect(xml).not.toContain("<lastmod>");

  return [...document.querySelectorAll("url > loc")].map(
    (loc) => loc.textContent
  );
}

beforeEach(() => {
  vi.stubEnv("SITE_URL", "https://meeplewall.com");
  mocks.countGames.mockResolvedValue(45_001 * 2);
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe("GET /sitemaps/games/[page]", () => {
  it("lists the file's stored games at their canonical addresses, in the order read", async () => {
    mocks.listGameAddressPage.mockResolvedValue([
      { id: 13, name: "CATAN" },
      { id: 822, name: "Carcassonne" },
      { id: 9_001, name: "東京" },
    ]);

    const response = await getFile("2.xml");

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe(
      "application/xml; charset=utf-8"
    );
    expect(await listedPages(response)).toEqual([
      "https://meeplewall.com/g/13-catan",
      "https://meeplewall.com/g/822-carcassonne",
      "https://meeplewall.com/g/9001",
    ]);
    expect(mocks.listGameAddressPage).toHaveBeenCalledWith("database", {
      pageIndex: 1,
      pageSize: 45_000,
    });
  });

  it("answers 404 for a file past the last from the count, without reading a page", async () => {
    mocks.countGames.mockResolvedValue(45_001);
    mocks.listGameAddressPage.mockResolvedValue([{ id: 13, name: "CATAN" }]);

    expect((await getFile("3.xml")).status).toBe(404);
    expect(mocks.listGameAddressPage).not.toHaveBeenCalled();
    expect((await getFile("2.xml")).status).toBe(200);
    expect(mocks.listGameAddressPage).toHaveBeenCalledTimes(1);
  });

  it("answers 404 for a file whose games went since the count was read", async () => {
    mocks.listGameAddressPage.mockResolvedValue([]);

    expect((await getFile("3.xml")).status).toBe(404);
  });

  it("answers 503 without reading a page when the count cannot be read", async () => {
    mocks.countGames.mockRejectedValue(new Error("connection refused"));

    expect((await getFile("1.xml")).status).toBe(503);
    expect(mocks.listGameAddressPage).not.toHaveBeenCalled();
  });

  it.each(["0.xml", "01.xml", "1", "page.xml"])(
    "answers 404 to %s without reading the database",
    async (fileName) => {
      expect((await getFile(fileName)).status).toBe(404);
      expect(mocks.listGameAddressPage).not.toHaveBeenCalled();
    }
  );

  it("answers 503 with Retry-After, never an empty list, when the database cannot be read", async () => {
    mocks.listGameAddressPage.mockRejectedValue(new Error("timeout"));

    const response = await getFile("1.xml");

    expect(response.status).toBe(503);
    expect(response.headers.get("Retry-After")).toBe("120");
    expect(await response.text()).not.toContain("urlset");
  });
});
