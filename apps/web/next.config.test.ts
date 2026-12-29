import { afterEach, describe, expect, it, vi } from "vitest";
import nextConfig from "./next.config";

afterEach(() => {
  vi.unstubAllEnvs();
});

/** The headers `next.config.ts` gives every path, under the current `NODE_ENV`. */
async function headerKeysOfEveryPath(): Promise<string[]> {
  if (nextConfig.headers === undefined) {
    throw new Error("next.config.ts sets no headers");
  }
  const rules = await nextConfig.headers();
  const everyPath = rules.find((rule) => rule.source === "/:path*");
  if (everyPath === undefined) {
    throw new Error("No headers rule for /:path*");
  }

  return everyPath.headers.map((header) => header.key);
}

describe("next.config headers", () => {
  it("sends HSTS from a production build", async () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(await headerKeysOfEveryPath()).toEqual([
      "X-Content-Type-Options",
      "Referrer-Policy",
      "X-Frame-Options",
      "Permissions-Policy",
      "Content-Security-Policy",
      "Strict-Transport-Security",
    ]);
  });

  it("sends the same headers without HSTS from a development build", async () => {
    vi.stubEnv("NODE_ENV", "development");

    expect(await headerKeysOfEveryPath()).toEqual([
      "X-Content-Type-Options",
      "Referrer-Policy",
      "X-Frame-Options",
      "Permissions-Policy",
      "Content-Security-Policy",
    ]);
  });

  it("adds a crossorigin attribute to the scripts Next renders", () => {
    expect(nextConfig.crossOrigin).toBe("anonymous");
  });
});

describe("next.config deploymentId", () => {
  /** The config as `next build` loads it under the current environment. */
  async function loadConfig(): Promise<typeof nextConfig> {
    vi.resetModules();
    const loaded = await import("./next.config");

    return loaded.default;
  }

  it("takes the deployment id from GIT_COMMIT_SHA", async () => {
    vi.stubEnv("GIT_COMMIT_SHA", "abc123def");

    expect((await loadConfig()).deploymentId).toBe("abc123def");
  });

  it("sets no deployment id when GIT_COMMIT_SHA is unset", async () => {
    vi.stubEnv("GIT_COMMIT_SHA", undefined);

    const config = await loadConfig();

    expect(config.deploymentId).toBeUndefined();
    expect(Object.hasOwn(config, "deploymentId")).toBe(false);
  });
});
