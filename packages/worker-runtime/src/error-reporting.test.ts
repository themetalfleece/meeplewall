import { createServer } from "node:http";
import {
  type SentryIngestStub,
  startSentryIngestStub,
} from "@meeplewall/error-report/testing/ingest-stub";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import {
  errorReportingEnvironmentShape,
  REPORT_FLUSH_MILLISECONDS,
  startErrorReporting,
  toErrorReportingConfig,
} from "./error-reporting.ts";

// These run the real SDK against a stand-in for Sentry's ingest on this machine. Each reporter is a
// client of its own, never the SDK's global one, so the tests share no state.

const eventSchema = z.looseObject({
  environment: z.string(),
  release: z.string().optional(),
  exception: z.object({
    values: z.array(z.looseObject({ type: z.string(), value: z.string() })),
  }),
  extra: z.record(z.string(), z.unknown()),
  contexts: z.looseObject({
    os: z.looseObject({ name: z.string() }),
    runtime: z.looseObject({ name: z.string(), version: z.string() }),
  }),
});

describe("startErrorReporting without a DSN", () => {
  it("starts no client and sends nothing", async () => {
    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const reporter = await startErrorReporting({
      dsn: undefined,
      release: "abc123",
      environment: "production",
    });
    reporter.report({ message: "Lost", error: new Error("lost") });
    await reporter.close(REPORT_FLUSH_MILLISECONDS);

    expect(reporter.isEnabled).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
  });
});

describe("startErrorReporting with a DSN", () => {
  let ingest: SentryIngestStub;

  beforeAll(async () => {
    ingest = await startSentryIngestStub({ port: 0 });
  });

  afterAll(async () => {
    await ingest.close();
  });

  it("sends a reported error scrubbed, with its log message and fields as extras", async () => {
    const reporter = await startErrorReporting({
      dsn: ingest.dsn,
      release: "abc123",
      environment: "production",
    });
    reporter.report({
      message: "Collection fetch failed",
      error: new Error(
        "BGG answered 500 for https://boardgamegeek.com/xmlapi2/collection?username=SecretUser&stats=1"
      ),
      fields: { username: "SecretUser", task: "collection" },
    });
    await reporter.close(REPORT_FLUSH_MILLISECONDS);

    const [envelope] = ingest.envelopes();
    const event = eventSchema.parse(envelope?.lines[2]);
    expect(reporter.isEnabled).toBe(true);
    expect(ingest.envelopes()).toHaveLength(1);
    expect(envelope?.text).not.toContain("SecretUser");
    expect(event.exception.values).toEqual([
      expect.objectContaining({
        type: "Error",
        value:
          "BGG answered 500 for https://boardgamegeek.com/xmlapi2/collection?username=[Filtered]&stats=1",
      }),
    ]);
    expect(event.extra).toEqual({
      task: "collection",
      logMessage: "Collection fetch failed",
    });
    expect(event.environment).toBe("production");
    expect(event.release).toBe("abc123");
    expect(event.contexts.runtime).toMatchObject({
      name: "node",
      version: process.version,
    });
    expect(event.contexts.os.name).not.toBe("");
    expect(envelope?.text).not.toContain('"server_name"');
  });

  it("records no breadcrumb of a console line or an outgoing request", async () => {
    const before = ingest.envelopes().length;
    const upstream = createServer((_request, response) => {
      response.end("ok");
    });
    await new Promise<void>((resolve) => {
      upstream.listen(0, "127.0.0.1", resolve);
    });
    const address = upstream.address();
    const port =
      typeof address === "object" && address !== null ? address.port : 0;
    const reporter = await startErrorReporting({
      dsn: ingest.dsn,
      release: undefined,
      environment: "local",
    });

    console.info("A console line the SDK's console integration would keep");
    await fetch(
      `http://127.0.0.1:${port}/xmlapi2/collection?username=SecretUser`
    );
    reporter.report({ message: "Failed", error: new Error("failed") });
    await reporter.close(REPORT_FLUSH_MILLISECONDS);
    await new Promise<void>((resolve) => {
      upstream.close(() => {
        resolve();
      });
    });

    const envelope = ingest.envelopes()[before];
    expect(ingest.envelopes()).toHaveLength(before + 1);
    expect(envelope?.text).toContain('"logMessage":"Failed"');
    expect(envelope?.text).not.toContain("xmlapi2");
    expect(envelope?.text).not.toContain('"breadcrumbs"');
  });
});

/**
 * Reports one error to an ingest that answers 429 with `retryAfterSeconds`, waits `waitMilliseconds`
 * after the answer, reports a second, and returns how many envelopes the ingest received.
 */
async function reportTwiceToRateLimitedIngest({
  retryAfterSeconds,
  waitMilliseconds,
}: {
  retryAfterSeconds: number;
  waitMilliseconds: number;
}): Promise<number> {
  let envelopes = 0;
  const limitedIngest = createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      envelopes += 1;
      response
        .writeHead(429, { "retry-after": String(retryAfterSeconds) })
        .end();
    });
  });
  await new Promise<void>((resolve) => {
    limitedIngest.listen(0, "localhost", resolve);
  });
  const address = limitedIngest.address();
  if (address === null || typeof address === "string") {
    throw new Error("The rate-limited ingest has no port");
  }
  const reporter = await startErrorReporting({
    dsn: `http://e2epublickey@localhost:${address.port}/1`,
    release: undefined,
    environment: "local",
  });

  reporter.report({ message: "First", error: new Error("first") });
  await vi.waitFor(() => {
    expect(envelopes).toBe(1);
  });
  // The transport reads the answer's headers after the ingest has counted the envelope.
  await new Promise((resolve) => {
    setTimeout(resolve, waitMilliseconds);
  });
  reporter.report({ message: "Second", error: new Error("second") });
  await reporter.close(REPORT_FLUSH_MILLISECONDS);
  await new Promise<void>((resolve) => {
    limitedIngest.close(() => {
      resolve();
    });
  });

  return envelopes;
}

describe("startErrorReporting against a rate-limited ingest", () => {
  it("sends nothing more while Sentry's 429 and its retry-after hold", async () => {
    expect(
      await reportTwiceToRateLimitedIngest({
        retryAfterSeconds: 60,
        waitMilliseconds: 200,
      })
    ).toBe(1);
  });

  // Without the header the SDK holds off for 60 seconds, so this is what proves it is read.
  it("sends again once the retry-after has passed", async () => {
    expect(
      await reportTwiceToRateLimitedIngest({
        retryAfterSeconds: 1,
        waitMilliseconds: 1_200,
      })
    ).toBe(2);
  });
});

describe("toErrorReportingConfig", () => {
  const schema = z.object(errorReportingEnvironmentShape);

  it("leaves reporting off when no variable is set", () => {
    expect(toErrorReportingConfig(schema.parse({}))).toEqual({
      dsn: undefined,
      release: undefined,
      environment: "local",
    });
  });

  it("reads empty and blank values as unset", () => {
    expect(
      toErrorReportingConfig(
        schema.parse({ SENTRY_DSN: "", SENTRY_RELEASE: "  " })
      )
    ).toEqual({ dsn: undefined, release: undefined, environment: "local" });
  });

  it("maps the DSN, the release and a production NODE_ENV", () => {
    expect(
      toErrorReportingConfig(
        schema.parse({
          SENTRY_DSN: " https://abc123@o1.ingest.de.sentry.io/4501 ",
          SENTRY_RELEASE: "abc123",
          NODE_ENV: "production",
        })
      )
    ).toEqual({
      dsn: "https://abc123@o1.ingest.de.sentry.io/4501",
      release: "abc123",
      environment: "production",
    });
  });

  it("refuses a DSN of another shape without echoing it", () => {
    const result = schema.safeParse({ SENTRY_DSN: "https://secret-key/4501" });

    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).not.toContain("secret-key");
  });
});
