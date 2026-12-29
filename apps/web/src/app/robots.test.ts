import { resolveRobots } from "next/dist/build/webpack/loaders/metadata/resolve-route-data";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import robots from "./robots";

interface RobotsGroup {
  userAgents: string[];
  rules: { field: string; value: string }[];
}

interface RobotsFile {
  groups: RobotsGroup[];
  /** The `Sitemap:` lines, which belong to no group. */
  sitemaps: string[];
}

/** The served file's groups, each run of `User-agent` lines and the rules under it, and its sitemaps. */
function readRobots(source: string): RobotsFile {
  const file: RobotsFile = { groups: [], sitemaps: [] };
  let current: RobotsGroup | null = null;
  for (const rawLine of source.split("\n")) {
    const line = rawLine.replace(/#.*/, "").trim();
    const separator = line.indexOf(":");
    if (separator === -1) {
      continue;
    }
    const field = line.slice(0, separator).trim().toLowerCase();
    const value = line.slice(separator + 1).trim();
    if (field === "sitemap") {
      file.sitemaps.push(value);
      continue;
    }
    if (field === "user-agent") {
      if (current === null || current.rules.length > 0) {
        current = { userAgents: [], rules: [] };
        file.groups.push(current);
      }
      current.userAgents.push(value);
      continue;
    }
    current?.rules.push({ field, value });
  }

  return file;
}

/** robots.txt as Next serves it from `robots()`. */
function servedRobots(): RobotsFile {
  return readRobots(resolveRobots(robots()));
}

beforeEach(() => {
  vi.stubEnv("SITE_URL", "https://meeplewall.com");
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("robots.txt", () => {
  // One group for every crawler and no group naming one, so no AI crawler is held to other rules.
  it("allows every crawler the whole site, AI crawlers included, with no disallow", () => {
    expect(servedRobots().groups).toEqual([
      { userAgents: ["*"], rules: [{ field: "allow", value: "/" }] },
    ]);
  });

  it("names the sitemap index once, at its absolute address on the configured origin", () => {
    expect(servedRobots().sitemaps).toEqual([
      "https://meeplewall.com/sitemap.xml",
    ]);

    vi.stubEnv("SITE_URL", "https://staging.meeplewall.test");

    expect(servedRobots().sitemaps).toEqual([
      "https://staging.meeplewall.test/sitemap.xml",
    ]);
  });
});
