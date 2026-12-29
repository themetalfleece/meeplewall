import { describe, expect, it, vi } from "vitest";
import { SheetStore } from "./SheetStore";

describe("SheetStore", () => {
  it("opens at the middle height, on the server too", () => {
    expect(new SheetStore().getSnapshot()).toBe(1);
    expect(SheetStore.getServerSnapshot()).toBe(1);
  });

  it("keeps the height it is moved to and tells its listeners, once per change", () => {
    const store = new SheetStore();
    const listener = vi.fn();
    store.subscribe(listener);

    store.set(2);
    store.set(2);

    expect(store.getSnapshot()).toBe(2);
    expect(listener).toHaveBeenCalledOnce();
  });
});
