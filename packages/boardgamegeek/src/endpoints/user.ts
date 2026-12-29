import { XMLParser } from "fast-xml-parser";
import { z } from "zod";
import {
  BggResponseError,
  PoliteHttpClient,
  throwUnlessOk,
} from "../transport/http.ts";
import { parseXml } from "../transport/xml.ts";

const USER_URL = "https://boardgamegeek.com/xmlapi2/user";

/** Reads how BGG spells a username, over XMLAPI2 `user`. */
export type BggUserClient = {
  /**
   * BGG's own spelling of `username`, or null when BGG answers with no name, or with one that
   * differs in more than case. One request, never retried: the caller has the typed spelling to
   * go on with.
   */
  fetchSpelling(options: { username: string }): Promise<string | null>;
};

const userDocumentSchema = z.object({ user: z.object({ name: z.string() }) });

/**
 * The answer also carries the person's real name, place and accounts elsewhere. Every attribute
 * but `name` is dropped by the parser, so none of it is held, stored or put in an error.
 */
const xmlParser = new XMLParser({
  ignoreAttributes: (attributeName) => attributeName !== "name",
  attributeNamePrefix: "",
});

const userOptionsSchema = z.object({
  http: z.instanceof(PoliteHttpClient),
  token: z.string().trim().min(1),
});

export type BggUserClientOptions = z.input<typeof userOptionsSchema>;

class XmlApiUserClient implements BggUserClient {
  readonly #http: PoliteHttpClient;
  readonly #token: string;

  constructor({ http, token }: { http: PoliteHttpClient; token: string }) {
    this.#http = http;
    this.#token = token;
  }

  async fetchSpelling({
    username,
  }: {
    username: string;
  }): Promise<string | null> {
    const url = `${USER_URL}?${new URLSearchParams({ name: username })}`;
    const response = await this.#http.get({
      url,
      headers: {
        Accept: "application/xml",
        Authorization: `Bearer ${this.#token}`,
      },
      maxAttempts: 1,
    });
    await throwUnlessOk({ url, response });

    const result = userDocumentSchema.safeParse(
      parseXml({ url, text: await response.text(), parser: xmlParser })
    );
    if (!result.success) {
      throw new BggResponseError({
        url,
        reason: z.prettifyError(result.error),
      });
    }
    const { name } = result.data.user;

    return name.toLowerCase() === username.toLowerCase() ? name : null;
  }
}

/**
 * Creates a client for BGG's XMLAPI2 user endpoint. `token` is the bearer token of an application
 * registered with BGG, and `http` the process's one `PoliteHttpClient`, shared with the other
 * clients so all wait for the same throttle. Throws, naming each field, when an option is missing
 * or invalid.
 */
export function createBggUserClient(
  options: BggUserClientOptions
): BggUserClient {
  const result = userOptionsSchema.safeParse(options);

  if (!result.success) {
    throw new TypeError(
      `Invalid BGG user client options:\n${z.prettifyError(result.error)}`
    );
  }

  return new XmlApiUserClient(result.data);
}
