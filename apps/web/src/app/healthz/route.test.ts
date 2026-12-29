import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "./route";

const query = vi.fn();

vi.mock("next/server", () => ({ connection: () => Promise.resolve() }));
vi.mock("@/lib/server/services", () => ({
  getDatabase: () => ({ $client: { query } }),
}));

beforeEach(() => {
  vi.stubEnv("LOG_LEVEL", "error");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  query.mockReset();
});

describe("GET /healthz", () => {
  it("answers 200 while Postgres answers", async () => {
    query.mockResolvedValue({ rows: [{ "?column?": 1 }] });

    const response = await GET();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(query).toHaveBeenCalledWith("select 1");
  });

  it("answers 503 and logs when Postgres fails", async () => {
    query.mockRejectedValue(new Error("connection refused"));

    const response = await GET();

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ status: "unavailable" });
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(console.error).toHaveBeenCalledOnce();
  });
});
