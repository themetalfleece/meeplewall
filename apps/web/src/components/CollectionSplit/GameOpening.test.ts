import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GameOpening } from "./GameOpening";

describe("GameOpening", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["performance"] });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("tells of a smooth scroll to an entry once, while it can still be running", () => {
    const opening = new GameOpening();
    expect(opening.takeGlide()).toBe(false);

    opening.noteGlide();
    vi.advanceTimersByTime(300);
    expect(opening.takeGlide()).toBe(true);
    expect(opening.takeGlide()).toBe(false);

    opening.noteGlide();
    vi.advanceTimersByTime(1000);
    expect(opening.takeGlide()).toBe(false);
  });

  it("forgets a smooth scroll to one game's entry as another opens", () => {
    const opening = new GameOpening();
    opening.noteGlide();

    opening.record({ source: "history", focused: null });

    expect(opening.takeGlide()).toBe(false);
  });
});
