import { describe, expect, it } from "vitest";
import { parseWorkerConfig } from "./env.ts";

const validEnvironment = {
  DATABASE_URL: "postgres://meeplewall:meeplewall@localhost:5433/meeplewall",
  BGG_USER_AGENT: "meeplewall tests",
  BGG_API_TOKEN: "a-bgg-token",
  WEB_INTERNAL_URL: "http://localhost:3000",
  INTERNAL_REVALIDATE_SECRET: "a-revalidate-secret-of-at-least-32-chars",
  SYNC_WORKER_HEALTH_PORT: "8081",
  LOG_LEVEL: "warn",
};

type VariableName = keyof typeof validEnvironment;

function errorMessageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    if (error instanceof Error) {
      return error.message;
    }
  }
  throw new Error("Expected an Error to be thrown");
}

describe("parseWorkerConfig", () => {
  it("maps every variable onto the config", () => {
    expect(parseWorkerConfig(validEnvironment)).toEqual({
      databaseUrl: validEnvironment.DATABASE_URL,
      bggUserAgent: "meeplewall tests",
      bggApiToken: "a-bgg-token",
      webInternalUrl: "http://localhost:3000",
      revalidateSecret: "a-revalidate-secret-of-at-least-32-chars",
      healthPort: 8081,
      logLevel: "warn",
      errorReporting: {
        dsn: undefined,
        release: undefined,
        environment: "local",
      },
    });
  });

  it("reports errors to the DSN Sentry gives, with the release, in production", () => {
    const config = parseWorkerConfig({
      ...validEnvironment,
      SENTRY_DSN: "https://abc123@o1.ingest.de.sentry.io/4501",
      SENTRY_RELEASE: "abc123",
      NODE_ENV: "production",
    });

    expect(config.errorReporting).toEqual({
      dsn: "https://abc123@o1.ingest.de.sentry.io/4501",
      release: "abc123",
      environment: "production",
    });
  });

  it("leaves error reporting off for an empty SENTRY_DSN", () => {
    const config = parseWorkerConfig({ ...validEnvironment, SENTRY_DSN: "" });

    expect(config.errorReporting.dsn).toBeUndefined();
  });

  it("throws naming SENTRY_DSN when it is not a DSN, without echoing it", () => {
    const message = errorMessageOf(() =>
      parseWorkerConfig({
        ...validEnvironment,
        SENTRY_DSN: "https://secret-looking-key/4501",
      })
    );

    expect(message).toMatch(/\bSENTRY_DSN:/);
    expect(message).not.toContain("secret-looking-key");
  });

  it.each(Object.keys(validEnvironment))(
    "throws naming %s when it is missing",
    (name) => {
      const environment = { ...validEnvironment, [name]: undefined };

      expect(() => parseWorkerConfig(environment)).toThrow(
        new RegExp(`\\b${name}:`)
      );
    }
  );

  it.each([
    ["DATABASE_URL", ""],
    ["BGG_USER_AGENT", "   "],
    ["BGG_API_TOKEN", ""],
    ["WEB_INTERNAL_URL", "localhost:3000"],
    ["WEB_INTERNAL_URL", "ftp://localhost"],
    ["INTERNAL_REVALIDATE_SECRET", "too-short"],
    ["SYNC_WORKER_HEALTH_PORT", "0"],
    ["SYNC_WORKER_HEALTH_PORT", "65536"],
    ["SYNC_WORKER_HEALTH_PORT", "eighty"],
    ["LOG_LEVEL", "verbose"],
  ] satisfies [VariableName, string][])(
    "throws naming %s when it is %j",
    (name, value) => {
      expect(() =>
        parseWorkerConfig({ ...validEnvironment, [name]: value })
      ).toThrow(new RegExp(`\\b${name}:`));
    }
  );

  it("names every problem at once", () => {
    const environment = {
      ...validEnvironment,
      DATABASE_URL: "",
      BGG_API_TOKEN: undefined,
    };

    expect(() => parseWorkerConfig(environment)).toThrow(
      /DATABASE_URL:.*BGG_API_TOKEN:/
    );
  });

  it("never echoes a value into the error", () => {
    const environment = {
      ...validEnvironment,
      SYNC_WORKER_HEALTH_PORT: "secret-looking-value",
    };

    expect(errorMessageOf(() => parseWorkerConfig(environment))).not.toContain(
      "secret-looking-value"
    );
  });
});
