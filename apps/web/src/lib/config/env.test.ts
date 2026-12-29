import { afterEach, describe, expect, it, vi } from "vitest";
import {
  checkBuildEnvironment,
  databaseUrl,
  deploymentIdFrom,
  internalRevalidateSecret,
  ipHashSecret,
  isDeployed,
  logLevel,
  readVariable,
  sentryUploadFrom,
  siteUrl,
  storagePublicBaseUrl,
  turnstileSecretKey,
} from "./env";

const SECRET = "a".repeat(32);

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("readVariable", () => {
  it("returns a valid value", () => {
    expect(
      readVariable({
        name: "SITE_URL",
        environment: { SITE_URL: "https://example.com" },
      })
    ).toBe("https://example.com");
  });

  it("throws naming a missing variable", () => {
    expect(() =>
      readVariable({ name: "DATABASE_URL", environment: {} })
    ).toThrow("DATABASE_URL is not set");
  });

  it("treats an empty value as missing", () => {
    expect(() =>
      readVariable({ name: "DATABASE_URL", environment: { DATABASE_URL: "" } })
    ).toThrow("DATABASE_URL is not set");
  });

  it("throws naming an invalid variable without echoing its value", () => {
    const read = () =>
      readVariable({
        name: "INTERNAL_REVALIDATE_SECRET",
        environment: { INTERNAL_REVALIDATE_SECRET: "short-secret" },
      });

    expect(read).toThrow(
      "INTERNAL_REVALIDATE_SECRET is invalid: must be at least 32 characters"
    );
    expect(read).not.toThrow(/short-secret/);
  });

  it("rejects a URL without an http scheme", () => {
    expect(() =>
      readVariable({
        name: "STORAGE_PUBLIC_BASE_URL",
        environment: { STORAGE_PUBLIC_BASE_URL: "localhost:9000/bucket" },
      })
    ).toThrow("STORAGE_PUBLIC_BASE_URL is invalid");
  });

  it("rejects a log level it does not know", () => {
    expect(() =>
      readVariable({ name: "LOG_LEVEL", environment: { LOG_LEVEL: "verbose" } })
    ).toThrow("LOG_LEVEL is invalid");
  });
});

describe("accessors", () => {
  it("read each variable from process.env", () => {
    vi.stubEnv("SITE_URL", "https://boards.example.com");
    vi.stubEnv("DATABASE_URL", "postgres://localhost/test");
    vi.stubEnv("STORAGE_PUBLIC_BASE_URL", "https://cdn.example.com");
    vi.stubEnv("INTERNAL_REVALIDATE_SECRET", SECRET);
    vi.stubEnv("LOG_LEVEL", "warn");
    vi.stubEnv("TURNSTILE_SECRET_KEY", "turnstile-secret");
    vi.stubEnv("IP_HASH_SECRET", SECRET);

    expect(siteUrl().origin).toBe("https://boards.example.com");
    expect(databaseUrl()).toBe("postgres://localhost/test");
    expect(storagePublicBaseUrl()).toBe("https://cdn.example.com");
    expect(internalRevalidateSecret()).toBe(SECRET);
    expect(logLevel()).toBe("warn");
    expect(turnstileSecretKey()).toBe("turnstile-secret");
    expect(ipHashSecret()).toBe(SECRET);
  });

  it("refuse an IP hash secret under 32 characters", () => {
    vi.stubEnv("IP_HASH_SECRET", "short");

    expect(() => ipHashSecret()).toThrow(
      "IP_HASH_SECRET is invalid: must be at least 32 characters"
    );
  });

  it("throw when their variable is unset", () => {
    vi.stubEnv("SITE_URL", undefined);

    expect(() => siteUrl()).toThrow("SITE_URL is not set");
  });
});

describe("isDeployed", () => {
  it("is true for a production build serving a public site", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SITE_URL", "https://meeplewall.com");

    expect(isDeployed()).toBe(true);
  });

  it.each([
    "http://localhost:3000",
    "http://127.0.0.1:3100",
    "http://[::1]:3000",
    "https://ci.invalid",
    "https://preview.example.invalid",
  ])("is false for a production build served at %s", (url) => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("SITE_URL", url);

    expect(isDeployed()).toBe(false);
  });

  it("is false outside a production build", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SITE_URL", "https://meeplewall.com");

    expect(isDeployed()).toBe(false);
  });
});

describe("checkBuildEnvironment", () => {
  it("fails a production build of a deployed site without the Turnstile site key", () => {
    expect(() =>
      checkBuildEnvironment({
        NODE_ENV: "production",
        SITE_URL: "https://meeplewall.com",
      })
    ).toThrow("NEXT_PUBLIC_TURNSTILE_SITE_KEY is not set");
    expect(() =>
      checkBuildEnvironment({
        NODE_ENV: "production",
        SITE_URL: "https://meeplewall.com",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
      })
    ).toThrow("NEXT_PUBLIC_TURNSTILE_SITE_KEY is not set");
  });

  it("passes a deployed build given the key", () => {
    expect(() =>
      checkBuildEnvironment({
        NODE_ENV: "production",
        SITE_URL: "https://meeplewall.com",
        NEXT_PUBLIC_TURNSTILE_SITE_KEY: "0x4AAAAAAAreal",
      })
    ).not.toThrow();
  });

  it.each(["https://ci.invalid", "http://localhost:3000"])(
    "lets a build for %s fall back to the test key",
    (url) => {
      expect(() =>
        checkBuildEnvironment({ NODE_ENV: "production", SITE_URL: url })
      ).not.toThrow();
    }
  );

  it("checks nothing outside a production build", () => {
    expect(() =>
      checkBuildEnvironment({ NODE_ENV: "development" })
    ).not.toThrow();
  });

  it.each([
    "https://public@o0.ingest.de.sentry.io/1",
    "https://0123abcd@o450000.ingest.us.sentry.io/4500000000000000",
    "http://public@localhost:3214/1",
    "https://public@sentry.example.com/sentry/2",
  ])("passes a build given the Sentry DSN %s", (dsn) => {
    expect(() =>
      checkBuildEnvironment({
        NODE_ENV: "production",
        SITE_URL: "https://ci.invalid",
        NEXT_PUBLIC_SENTRY_DSN: dsn,
      })
    ).not.toThrow();
  });

  it.each([
    "not a url",
    "https://o0.ingest.de.sentry.io/1",
    "https://public@o0.ingest.de.sentry.io/",
    "https://public@o0.ingest.de.sentry.io/project",
    "https://e2e-public-key@o0.ingest.de.sentry.io/1",
    "ftp://public@o0.ingest.de.sentry.io/1",
  ])(
    "fails a build given a malformed Sentry DSN, %s, without echoing it",
    (dsn) => {
      const check = () =>
        checkBuildEnvironment({
          NODE_ENV: "development",
          NEXT_PUBLIC_SENTRY_DSN: dsn,
        });

      expect(check).toThrow("NEXT_PUBLIC_SENTRY_DSN is invalid");
      expect(check).not.toThrow(dsn);
    }
  );

  it("passes a build with no Sentry DSN, or an empty one, which leaves reporting off", () => {
    expect(() =>
      checkBuildEnvironment({ NODE_ENV: "development" })
    ).not.toThrow();
    expect(() =>
      checkBuildEnvironment({
        NODE_ENV: "development",
        NEXT_PUBLIC_SENTRY_DSN: "",
      })
    ).not.toThrow();
  });

  const UMAMI_SCRIPT_URL = "https://umami.example.com/script.js";
  const UMAMI_WEBSITE_ID = "8d3f1c2e-5b7a-4c9d-a1e2-3f4b5c6d7e8f";

  it("passes a build given both Umami variables, or neither, empty counting as unset", () => {
    for (const variables of [
      {
        NEXT_PUBLIC_UMAMI_SCRIPT_URL: UMAMI_SCRIPT_URL,
        NEXT_PUBLIC_UMAMI_WEBSITE_ID: UMAMI_WEBSITE_ID,
      },
      {},
      { NEXT_PUBLIC_UMAMI_SCRIPT_URL: "", NEXT_PUBLIC_UMAMI_WEBSITE_ID: "" },
    ]) {
      expect(() =>
        checkBuildEnvironment({ NODE_ENV: "development", ...variables })
      ).not.toThrow();
    }
  });

  it("fails a build given one Umami variable alone, naming the missing one", () => {
    expect(() =>
      checkBuildEnvironment({
        NODE_ENV: "development",
        NEXT_PUBLIC_UMAMI_WEBSITE_ID: UMAMI_WEBSITE_ID,
      })
    ).toThrow("NEXT_PUBLIC_UMAMI_SCRIPT_URL is not set");
    expect(() =>
      checkBuildEnvironment({
        NODE_ENV: "development",
        NEXT_PUBLIC_UMAMI_SCRIPT_URL: UMAMI_SCRIPT_URL,
        NEXT_PUBLIC_UMAMI_WEBSITE_ID: "",
      })
    ).toThrow("NEXT_PUBLIC_UMAMI_WEBSITE_ID is not set");
  });

  it.each([
    ["NEXT_PUBLIC_UMAMI_SCRIPT_URL", "umami.example.com/script.js"],
    ["NEXT_PUBLIC_UMAMI_SCRIPT_URL", "javascript:alert(1)"],
    ["NEXT_PUBLIC_UMAMI_WEBSITE_ID", "meeplewall"],
  ])(
    "fails a build given a malformed %s, %s, without echoing it",
    (name, value) => {
      const check = () =>
        checkBuildEnvironment({
          NODE_ENV: "development",
          NEXT_PUBLIC_UMAMI_SCRIPT_URL: UMAMI_SCRIPT_URL,
          NEXT_PUBLIC_UMAMI_WEBSITE_ID: UMAMI_WEBSITE_ID,
          [name]: value,
        });

      expect(check).toThrow(`${name} is invalid`);
      expect(check).not.toThrow(value);
    }
  );

  it("fails a production build without SITE_URL, naming it", () => {
    expect(() => checkBuildEnvironment({ NODE_ENV: "production" })).toThrow(
      "SITE_URL is not set"
    );
  });
});

describe("deploymentIdFrom", () => {
  it("returns the commit SHA it was given", () => {
    expect(
      deploymentIdFrom({
        GIT_COMMIT_SHA: "31f48af0c2e2794a61e808c0b1d2c3d4e5f6a7b8",
      })
    ).toBe("31f48af0c2e2794a61e808c0b1d2c3d4e5f6a7b8");
  });

  it("accepts the hyphens and underscores Next allows", () => {
    expect(deploymentIdFrom({ GIT_COMMIT_SHA: "release_2-a" })).toBe(
      "release_2-a"
    );
  });

  it("returns undefined for a build given no SHA", () => {
    expect(deploymentIdFrom({})).toBeUndefined();
  });

  it("treats an empty SHA, as an unset build arg passes it, as none", () => {
    expect(deploymentIdFrom({ GIT_COMMIT_SHA: "" })).toBeUndefined();
  });

  it("fails naming the variable on a character Next refuses", () => {
    const read = () => deploymentIdFrom({ GIT_COMMIT_SHA: "v1.2/main" });

    expect(read).toThrow(
      "GIT_COMMIT_SHA is invalid: only letters, digits, hyphens and underscores are allowed"
    );
    expect(read).not.toThrow(/v1\.2/);
  });
});

describe("sentryUploadFrom", () => {
  const upload = {
    SENTRY_AUTH_TOKEN: "sntrys_upload-token",
    SENTRY_ORG: "meeplewall",
    SENTRY_PROJECT: "meeplewall-web",
  };

  it("returns the token, organisation and project of a build that uploads", () => {
    expect(sentryUploadFrom(upload)).toEqual({
      authToken: "sntrys_upload-token",
      org: "meeplewall",
      project: "meeplewall-web",
    });
  });

  it.each([undefined, ""])(
    "is undefined for a build whose token is %j, whatever else it was given",
    (token) => {
      expect(
        sentryUploadFrom({ ...upload, SENTRY_AUTH_TOKEN: token })
      ).toBeUndefined();
    }
  );

  it.each(["SENTRY_ORG", "SENTRY_PROJECT"])(
    "fails a build given the token without %s, naming it and not the token",
    (name) => {
      const read = () => sentryUploadFrom({ ...upload, [name]: "" });

      expect(read).toThrow(`${name} is not set`);
      expect(read).not.toThrow("sntrys_upload-token");
    }
  );
});
