import { describe, expect, it } from "vitest";
import { isSentryDsn } from "./dsn.ts";

describe("isSentryDsn", () => {
  it.each([
    "https://abc123@o1.ingest.de.sentry.io/4501",
    "https://abc123@sentry.example.com/path/4501",
    "http://e2epublickey@localhost:4100/1",
  ])("accepts %s", (value) => {
    expect(isSentryDsn(value)).toBe(true);
  });

  it.each([
    "",
    "not a url",
    "https://o1.ingest.de.sentry.io/4501",
    "https://ab-c@o1.ingest.de.sentry.io/4501",
    "https://abc@o1.ingest.de.sentry.io/project",
    "https://abc@o1.ingest.de.sentry.io/",
    "ftp://abc@o1.ingest.de.sentry.io/4501",
  ])("refuses %j", (value) => {
    expect(isSentryDsn(value)).toBe(false);
  });
});
