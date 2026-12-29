import { XMLParser } from "fast-xml-parser";
import { describe, expect, it } from "vitest";
import { BggResponseError } from "./http.ts";
import { parseXml } from "./xml.ts";

const URL = "https://boardgamegeek.com/xmlapi2/thing?id=13";
const parser = new XMLParser({ ignoreAttributes: false });

describe("parseXml", () => {
  it("parses a well-formed body", () => {
    expect(
      parseXml({ url: URL, text: '<items><item id="13"/></items>', parser })
    ).toEqual({ items: { item: { "@_id": "13" } } });
  });

  it.each([
    ["an unclosed element", '<items><item id="13">'],
    ["mismatched tags", "<items></item>"],
    ["plain text", "Rate limit exceeded"],
  ])("throws BggResponseError for %s", (...[, text]: [string, string]) => {
    expect(() => parseXml({ url: URL, text, parser })).toThrow(
      new BggResponseError({ url: URL, reason: "the body is not XML" })
    );
  });
});
