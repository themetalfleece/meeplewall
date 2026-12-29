import { afterEach, describe, expect, it, vi } from "vitest";
import {
  isProductionBuild,
  sentryDsn,
  sentryRelease,
  TURNSTILE_TEST_SITE_KEY,
  turnstileSiteKey,
  umamiConfig,
} from "./env.client";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("turnstileSiteKey", () => {
  it("returns the site key the build was given", () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "0x4AAAAAAAreal");

    expect(turnstileSiteKey()).toBe("0x4AAAAAAAreal");
  });

  it.each([undefined, ""])(
    "falls back to Cloudflare's always-pass test key when it is %j",
    (value) => {
      vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", value);

      expect(turnstileSiteKey()).toBe(TURNSTILE_TEST_SITE_KEY);
    }
  );
});

describe("isProductionBuild", () => {
  it("is true in a production build", () => {
    vi.stubEnv("NODE_ENV", "production");

    expect(isProductionBuild()).toBe(true);
  });

  it.each(["development", "test"])(
    "is false when NODE_ENV is %s",
    (nodeEnv) => {
      vi.stubEnv("NODE_ENV", nodeEnv);

      expect(isProductionBuild()).toBe(false);
    }
  );
});

describe("sentryDsn", () => {
  it("returns the DSN the build was given", () => {
    vi.stubEnv(
      "NEXT_PUBLIC_SENTRY_DSN",
      "https://public@o0.ingest.de.sentry.io/1"
    );

    expect(sentryDsn()).toBe("https://public@o0.ingest.de.sentry.io/1");
  });

  it.each([undefined, ""])(
    "is undefined, leaving error reporting off, when it is %j",
    (value) => {
      vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", value);

      expect(sentryDsn()).toBeUndefined();
    }
  );
});

describe("sentryRelease", () => {
  it("returns the release Sentry's build step inlined", () => {
    vi.stubEnv("_sentryRelease", "4f1c2e9");

    expect(sentryRelease()).toBe("4f1c2e9");
  });

  it.each([undefined, ""])("is undefined when it is %j", (value) => {
    vi.stubEnv("_sentryRelease", value);

    expect(sentryRelease()).toBeUndefined();
  });
});

describe("umamiConfig", () => {
  it("returns the tracker's address and the website id the build was given", () => {
    vi.stubEnv(
      "NEXT_PUBLIC_UMAMI_SCRIPT_URL",
      "https://umami.example.com/script.js"
    );
    vi.stubEnv(
      "NEXT_PUBLIC_UMAMI_WEBSITE_ID",
      "8d3f1c2e-5b7a-4c9d-a1e2-3f4b5c6d7e8f"
    );

    expect(umamiConfig()).toEqual({
      scriptUrl: "https://umami.example.com/script.js",
      websiteId: "8d3f1c2e-5b7a-4c9d-a1e2-3f4b5c6d7e8f",
    });
  });

  it.each([
    [undefined, undefined],
    ["", ""],
    ["https://umami.example.com/script.js", ""],
    [undefined, "8d3f1c2e-5b7a-4c9d-a1e2-3f4b5c6d7e8f"],
  ])(
    "is undefined, leaving page views off, for the address %j and the id %j",
    (scriptUrl, websiteId) => {
      vi.stubEnv("NEXT_PUBLIC_UMAMI_SCRIPT_URL", scriptUrl);
      vi.stubEnv("NEXT_PUBLIC_UMAMI_WEBSITE_ID", websiteId);

      expect(umamiConfig()).toBeUndefined();
    }
  );
});
