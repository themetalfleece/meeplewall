import { afterEach, describe, expect, it, vi } from "vitest";
import { warnStorageWriteFailed } from "./storage-write-warning";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("warnStorageWriteFailed", () => {
  it("logs once per storage key, however often each is refused", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = new DOMException("Quota exceeded", "QuotaExceededError");

    for (const storageKey of ["test:first", "test:second", "test:first"]) {
      warnStorageWriteFailed({ storageKey, error });
      warnStorageWriteFailed({ storageKey, error });
    }

    expect(
      warn.mock.calls.map(([line]) => JSON.parse(String(line)).storageKey)
    ).toEqual(["test:first", "test:second"]);
  });
});
