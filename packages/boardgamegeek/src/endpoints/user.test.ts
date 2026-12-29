import { afterEach, describe, expect, it, vi } from "vitest";
import { readUserFixture } from "../fixtures/fixtures.ts";
import {
  BggHttpError,
  BggResponseError,
  BggTimeoutError,
  createPoliteHttpClient,
} from "../transport/http.ts";
import { createBggUserClient } from "./user.ts";

const TOKEN = "test-token";

function stubResponse(body: string, status = 200) {
  return vi
    .spyOn(globalThis, "fetch")
    .mockImplementation(async () => new Response(body, { status }));
}

function createClient() {
  return createBggUserClient({
    http: createPoliteHttpClient({
      userAgent: "meeplewall tests",
      requestsPerSecond: 10,
    }),
    token: TOKEN,
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createBggUserClient", () => {
  it("throws naming the token when it is blank", () => {
    expect(() =>
      createBggUserClient({
        http: createPoliteHttpClient({
          userAgent: "meeplewall tests",
          requestsPerSecond: 10,
        }),
        token: " ",
      })
    ).toThrow(/token/);
  });

  it("asks XMLAPI2 user for the name with the bearer token, and answers BGG's spelling alone", async () => {
    const fetchSpy = stubResponse(readUserFixture());

    expect(
      await createClient().fetchSpelling({ username: "EXAMPLEmeeple" })
    ).toBe("ExampleMeeple");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledWith(
      "https://boardgamegeek.com/xmlapi2/user?name=EXAMPLEmeeple",
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: `Bearer ${TOKEN}` }),
      })
    );
  });

  it("escapes a name with a space or a dot", async () => {
    const fetchSpy = stubResponse('<user id="1" name="Example M. Eeple"/>');

    expect(
      await createClient().fetchSpelling({ username: "example m. eeple" })
    ).toBe("Example M. Eeple");
    expect(fetchSpy.mock.calls[0]?.[0]).toBe(
      "https://boardgamegeek.com/xmlapi2/user?name=example+m.+eeple"
    );
  });

  it("keeps a name of digits as text", async () => {
    stubResponse('<user id="1" name="007"/>');

    expect(await createClient().fetchSpelling({ username: "007" })).toBe("007");
  });

  it.each([
    ["another name", '<user id="2" name="SomeoneElse"/>'],
    ["an empty name", '<user id="" name=""/>'],
  ])("is null for an answer with %s", async (_label, body) => {
    stubResponse(body);

    expect(
      await createClient().fetchSpelling({ username: "examplemeeple" })
    ).toBeNull();
  });

  it("names none of the person's details when the answer has no name", async () => {
    stubResponse(readUserFixture().replace(' name="ExampleMeeple"', ""));

    const failure = await createClient()
      .fetchSpelling({ username: "examplemeeple" })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(BggResponseError);
    expect(String(failure)).not.toMatch(
      /Invented|Person|Nowhere|Atlantis|1234567|example\.invalid/i
    );
  });

  it("throws for a body that is not XML", async () => {
    stubResponse("not xml <");

    await expect(
      createClient().fetchSpelling({ username: "examplemeeple" })
    ).rejects.toBeInstanceOf(BggResponseError);
  });

  it.each([429, 503, 500])(
    "sends one request and no retry when BGG answers %i",
    async (status) => {
      const fetchSpy = stubResponse("", status);

      await expect(
        createClient().fetchSpelling({ username: "examplemeeple" })
      ).rejects.toBeInstanceOf(BggHttpError);
      expect(fetchSpy).toHaveBeenCalledTimes(1);
    }
  );

  it("sends no second request when BGG misses the deadline", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new DOMException("Too slow", "TimeoutError"));

    await expect(
      createClient().fetchSpelling({ username: "examplemeeple" })
    ).rejects.toBeInstanceOf(BggTimeoutError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
