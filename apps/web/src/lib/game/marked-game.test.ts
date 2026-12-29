import { afterEach, describe, expect, it, vi } from "vitest";
import type { GameReadState } from "./game-read-header";

const { checkGamePath, loadGame } = vi.hoisted(() => ({
  checkGamePath: vi.fn(),
  loadGame: vi.fn(),
}));

vi.mock("next/cache", () => ({ io: vi.fn() }));
vi.mock("./game-redirect", () => ({ checkGamePath }));
vi.mock("./games", () => ({ loadGame }));

const { isMarkedAfterFailedRead } = await import("./marked-game");

const { READ_GRACE_MS } = await import("@/lib/server/read-grace");

afterEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("isMarkedAfterFailedRead", () => {
  it.each(["unread", "unanswered"] satisfies GameReadState[])(
    "is true for a marked id with no stored game, after a proxy read that ended %s",
    async (gameRead) => {
      loadGame.mockResolvedValue(null);
      checkGamePath.mockResolvedValue({ kind: "not_found" });

      expect(await isMarkedAfterFailedRead({ bggId: 404, gameRead })).toBe(
        true
      );
      expect(checkGamePath).toHaveBeenCalledWith({
        bggId: 404,
        collection: null,
      });
    }
  );

  it("is false once the mark's read outlasts its moment, after a database that did not answer the proxy", async () => {
    vi.useFakeTimers();
    loadGame.mockResolvedValue(null);
    checkGamePath.mockReturnValue(new Promise(() => undefined));

    const isMarked = isMarkedAfterFailedRead({
      bggId: 404,
      gameRead: "unanswered",
    });
    await vi.advanceTimersByTimeAsync(READ_GRACE_MS);

    expect(await isMarked).toBe(false);
  });

  it.each(["missing", "failed"])(
    "is false when the mark's read is %s",
    async (kind) => {
      loadGame.mockResolvedValue(null);
      checkGamePath.mockResolvedValue({ kind });

      expect(
        await isMarkedAfterFailedRead({ bggId: 404, gameRead: "unread" })
      ).toBe(false);
    }
  );

  it("reads no mark for a game the page's own read finds", async () => {
    loadGame.mockResolvedValue({ name: "CATAN" });

    expect(
      await isMarkedAfterFailedRead({ bggId: 13, gameRead: "unread" })
    ).toBe(false);
    expect(checkGamePath).not.toHaveBeenCalled();
  });

  it.each(["stored", "missing"] satisfies GameReadState[])(
    "reads nothing when the proxy's read answered %s",
    async (gameRead) => {
      expect(await isMarkedAfterFailedRead({ bggId: 404, gameRead })).toBe(
        false
      );
      expect(loadGame).not.toHaveBeenCalled();
      expect(checkGamePath).not.toHaveBeenCalled();
    }
  );
});
