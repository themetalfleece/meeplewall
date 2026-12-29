// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { whenOnline } from "./when-online";

describe("whenOnline", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("runs the task at once on a page that is online", () => {
    const task = vi.fn();

    whenOnline(task);
    window.dispatchEvent(new Event("online"));

    expect(task).toHaveBeenCalledTimes(1);
  });

  it("holds the task offline, and runs it once when the connection returns", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const task = vi.fn();

    whenOnline(task);
    expect(task).not.toHaveBeenCalled();
    window.dispatchEvent(new Event("online"));
    window.dispatchEvent(new Event("online"));

    expect(task).toHaveBeenCalledTimes(1);
  });

  it("runs nothing once called off", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const task = vi.fn();

    whenOnline(task)();
    window.dispatchEvent(new Event("online"));

    expect(task).not.toHaveBeenCalled();
  });
});
