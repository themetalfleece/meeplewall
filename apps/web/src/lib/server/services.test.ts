import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { on } = vi.hoisted(() => ({ on: vi.fn() }));

vi.mock("@meeplewall/db/database", () => ({
  createDatabase: vi.fn(() => ({ $client: { on } })),
}));

const { createDatabase } = await import("@meeplewall/db/database");
const { getDatabase } = await import("./services");

beforeEach(() => {
  globalThis.meeplewallServices = undefined;
  vi.stubEnv("DATABASE_URL", "postgres://localhost/test");
});

afterEach(() => {
  globalThis.meeplewallServices = undefined;
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("getDatabase", () => {
  it("opens the pool once, bounded to 10 seconds for a connection, 3 a statement and 3.5 the client's wait, and reuses it", () => {
    const first = getDatabase();

    expect(getDatabase()).toBe(first);
    expect(createDatabase).toHaveBeenCalledTimes(1);
    expect(createDatabase).toHaveBeenCalledWith({
      connectionString: "postgres://localhost/test",
      bounds: {
        connectMilliseconds: 10_000,
        queryMilliseconds: 3_500,
        statementMilliseconds: 3_000,
      },
    });
  });

  it("logs idle pool errors instead of crashing", () => {
    getDatabase();

    expect(on).toHaveBeenCalledWith("error", expect.any(Function));
  });
});
