import { ensureUser, findUser } from "@meeplewall/db/repositories/users";
import {
  resolveTestServerUrl,
  useTestDatabase,
} from "@meeplewall/db/testing/vitest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { POST } from "./route";

const serverUrl = await resolveTestServerUrl();

const BROWSER =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36";

function view(uId: string, userAgent = BROWSER): Promise<Response> {
  return POST(
    new Request(`https://meeplewall.com/api/view/${uId}`, {
      method: "POST",
      headers: { "user-agent": userAgent },
    }),
    { params: Promise.resolve({ uId }) }
  );
}

describe.skipIf(serverUrl === undefined)("POST /api/view/[uId]", () => {
  const database = useTestDatabase(serverUrl);

  beforeEach(() => {
    globalThis.meeplewallServices = { database: database() };
  });

  afterAll(() => {
    globalThis.meeplewallServices = undefined;
  });

  it("records the view of a stored user and answers 204", async () => {
    await ensureUser(database(), { username: "alice" });

    const response = await view("Alice");

    expect(response.status).toBe(204);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(
      (await findUser(database(), { username: "alice" }))?.lastViewedAt
    ).toBeInstanceOf(Date);
  });

  it("writes the view at most once a day", async () => {
    await ensureUser(database(), { username: "alice" });
    await database().$client.query(
      "update bgg_users set last_viewed_at = now() - interval '1 hour'"
    );
    const before = (await findUser(database(), { username: "alice" }))
      ?.lastViewedAt;

    await view("alice");

    expect(
      (await findUser(database(), { username: "alice" }))?.lastViewedAt
    ).toEqual(before);
  });

  it("answers 204 for an unknown name and creates no user", async () => {
    const response = await view("nobody");

    expect(response.status).toBe(204);
    expect(await findUser(database(), { username: "nobody" })).toBeUndefined();
  });

  it("records nothing for a crawler, and still answers 204", async () => {
    await ensureUser(database(), { username: "alice" });

    const response = await view(
      "alice",
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)"
    );

    expect(response.status).toBe(204);
    expect(
      (await findUser(database(), { username: "alice" }))?.lastViewedAt
    ).toBeNull();
  });

  it("answers 400 to a segment that cannot be a BGG username", async () => {
    expect((await view("%3Cscript%3E")).status).toBe(400);
  });
});
