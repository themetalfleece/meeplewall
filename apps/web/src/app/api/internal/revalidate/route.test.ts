import { revalidateTag } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "./route";

vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));

const SECRET = "a-revalidate-secret-of-at-least-32-characters";

function revalidateRequest({
  authorization,
  body,
}: {
  authorization?: string;
  body: string;
}): Request {
  const headers = new Headers({ "content-type": "application/json" });
  if (authorization !== undefined) {
    headers.set("authorization", authorization);
  }

  return new Request("https://meeplewall.com/api/internal/revalidate", {
    method: "POST",
    headers,
    body,
  });
}

beforeEach(() => {
  vi.stubEnv("INTERNAL_REVALIDATE_SECRET", SECRET);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("POST /api/internal/revalidate", () => {
  it("expires the game's cached reads for the image processor", async () => {
    const response = await POST(
      revalidateRequest({
        authorization: `Bearer ${SECRET}`,
        body: JSON.stringify({ bggGameId: 13 }),
      })
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ revalidated: true });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(revalidateTag).toHaveBeenCalledWith("game:13", { expire: 0 });
  });

  it("marks the sitemap's reads stale, so a stored game joins the sitemap", async () => {
    const response = await POST(
      revalidateRequest({
        authorization: `Bearer ${SECRET}`,
        body: JSON.stringify({ bggGameId: 13 }),
      })
    );

    expect(response.status).toBe(200);
    expect(revalidateTag).toHaveBeenCalledWith("sitemap", "max");
  });

  it("refuses a request without the bearer secret", async () => {
    const response = await POST(
      revalidateRequest({ body: JSON.stringify({ bggGameId: 13 }) })
    );

    expect(response.status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it("refuses a wrong secret", async () => {
    const response = await POST(
      revalidateRequest({
        authorization: "Bearer not-the-secret",
        body: JSON.stringify({ bggGameId: 13 }),
      })
    );

    expect(response.status).toBe(401);
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([
    ["a body that is not JSON", "{"],
    ["a missing game id", JSON.stringify({})],
    [
      "a game id that is not a positive integer",
      JSON.stringify({ bggGameId: -1 }),
    ],
  ])("answers 400 to %s", async (_case, body) => {
    const response = await POST(
      revalidateRequest({ authorization: `Bearer ${SECRET}`, body })
    );

    expect(response.status).toBe(400);
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
