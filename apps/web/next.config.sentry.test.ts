import type { SentryBuildOptions } from "@sentry/nextjs/config";
import { afterEach, describe, expect, it, vi } from "vitest";

// What next.config.ts asks of Sentry's build wrapper, read by recording the options it passes.
// The wrapper itself is left to Sentry; next.config.test.ts covers the config it returns.

const { recorded } = vi.hoisted(() => {
  const record: { options: unknown } = { options: undefined };
  return { recorded: record };
});
vi.mock("@sentry/nextjs/config", () => ({
  withSentryConfig: (config: unknown, options: unknown) => {
    recorded.options = options;
    return config;
  },
}));

/** The options next.config.ts passes Sentry under the current environment. */
async function sentryOptions(): Promise<unknown> {
  vi.resetModules();
  recorded.options = undefined;
  await import("./next.config");

  return recorded.options;
}

afterEach(() => {
  vi.unstubAllEnvs();
});

const UPLOAD = {
  SENTRY_AUTH_TOKEN: "sntrys_upload-token",
  SENTRY_ORG: "meeplewall",
  SENTRY_PROJECT: "meeplewall-web",
};

describe("next.config Sentry build options", () => {
  it("uploads nothing, creates no release, prints nothing and still deletes the browser's maps without a token", async () => {
    vi.stubEnv("SENTRY_AUTH_TOKEN", "");
    vi.stubEnv("GIT_COMMIT_SHA", "");

    const expected: SentryBuildOptions = {
      release: { create: false, finalize: false },
      sourcemaps: { upload: false, injectDebugIds: false, delete: true },
      telemetry: false,
      silent: true,
      buildTimeInstrumentation: false,
      routeManifestInjection: false,
      bundleSizeOptimizations: {
        excludeDebugStatements: true,
        excludeTracing: true,
      },
    };
    expect(await sentryOptions()).toEqual(expected);
  });

  it("uploads the maps as the deployed commit's release with a token", async () => {
    for (const [name, value] of Object.entries(UPLOAD)) {
      vi.stubEnv(name, value);
    }
    vi.stubEnv("GIT_COMMIT_SHA", "abc123");

    const expected: SentryBuildOptions = {
      org: "meeplewall",
      project: "meeplewall-web",
      authToken: "sntrys_upload-token",
      release: { name: "abc123", create: true, finalize: true },
      sourcemaps: { upload: true, injectDebugIds: true, delete: true },
      telemetry: false,
      silent: false,
      buildTimeInstrumentation: false,
      routeManifestInjection: false,
      bundleSizeOptimizations: {
        excludeDebugStatements: true,
        excludeTracing: true,
      },
    };
    expect(await sentryOptions()).toEqual(expected);
  });

  it("fails the build given a token without the project to upload to", async () => {
    for (const [name, value] of Object.entries(UPLOAD)) {
      vi.stubEnv(name, value);
    }
    vi.stubEnv("SENTRY_PROJECT", "");

    await expect(sentryOptions()).rejects.toThrow("SENTRY_PROJECT is not set");
  });
});
