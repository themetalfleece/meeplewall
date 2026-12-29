import type { XMLParser } from "fast-xml-parser";
import { SyntaxValidator } from "fast-xml-validator";
import { z } from "zod";
import { BggResponseError } from "./http.ts";

/** Parses an XMLAPI2 body with `parser`, throwing `BggResponseError` when it is not XML. */
export function parseXml({
  url,
  text,
  parser,
}: {
  url: string;
  text: string;
  parser: XMLParser;
}): unknown {
  try {
    // fast-xml-parser does not check that a body is well-formed, so a page of HTML or plain
    // text would parse into nonsense instead of failing here.
    SyntaxValidator.validate(text);
    const document: unknown = parser.parse(text);

    return document;
  } catch {
    throw new BggResponseError({ url, reason: "the body is not XML" });
  }
}

/** A BGG object id, sent as a numeric string attribute. */
export const bggIdSchema = z
  .union([z.number(), z.string()])
  .transform(Number)
  .pipe(z.number().int().positive());
