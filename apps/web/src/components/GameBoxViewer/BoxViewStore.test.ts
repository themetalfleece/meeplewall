// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BoxViewStore, UNCHECKED_SNAPSHOT } from "./BoxViewStore";
import { BOX_VIEW_STORAGE_KEY } from "./GameBoxViewer.constants";
import type { DeviceCheck } from "./GameBoxViewer.types";

const STRONG: DeviceCheck = { webgl: true, weak: false };
const WEAK: DeviceCheck = { webgl: true, weak: true };

function storedChoice(): unknown {
  const raw = localStorage.getItem(BOX_VIEW_STORAGE_KEY);
  return raw === null ? null : JSON.parse(raw);
}

function createStore({
  device = STRONG,
  storage = () => localStorage,
}: {
  device?: DeviceCheck | null;
  storage?: () => Storage | null;
} = {}) {
  const inspectDevice = vi.fn(() => device);
  const store = new BoxViewStore({ storage, inspectDevice });

  return { store, inspectDevice };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("BoxViewStore", () => {
  it("knows nothing until it starts, then checks the device once", () => {
    const { store, inspectDevice } = createStore();
    expect(store.getSnapshot()).toBe(UNCHECKED_SNAPSHOT);

    store.start();
    store.start();

    expect(inspectDevice).toHaveBeenCalledTimes(1);
    expect(store.getSnapshot()).toEqual({
      device: STRONG,
      choice: null,
      contextLost: false,
      webglFailed: false,
    });
  });

  it("stores nothing and stays unchecked when the check gives no verdict, then checks again", () => {
    const { store, inspectDevice } = createStore({ device: null });

    store.start();

    expect(store.getSnapshot()).toBe(UNCHECKED_SNAPSHOT);
    expect(storedChoice()).toBeNull();

    inspectDevice.mockReturnValue(STRONG);
    store.start();

    expect(inspectDevice).toHaveBeenCalledTimes(2);
    expect(store.getSnapshot().device).toEqual(STRONG);
  });

  it("stores the check's choice of the flat cover on a weak device", () => {
    const { store } = createStore({ device: WEAK });

    store.start();

    expect(storedChoice()).toEqual({ mode: "2d", by: "check" });
    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "check" });
  });

  it("leaves a visitor's stored choice alone on a weak device", () => {
    localStorage.setItem(
      BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "3d", by: "visitor" })
    );
    const { store } = createStore({ device: WEAK });

    store.start();

    expect(storedChoice()).toEqual({ mode: "3d", by: "visitor" });
    expect(store.getSnapshot().choice).toEqual({ mode: "3d", by: "visitor" });
  });

  it("stores nothing on a strong device", () => {
    const { store } = createStore();

    store.start();

    expect(storedChoice()).toBeNull();
  });

  it("stores the visitor's choice and tells its listeners", () => {
    const { store } = createStore();
    store.start();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.choose("2d");

    expect(storedChoice()).toEqual({ mode: "2d", by: "visitor" });
    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "visitor" });
    expect(listener).toHaveBeenCalled();
    unsubscribe();
  });

  it("stores the probe's slow verdict as the check's choice", () => {
    const { store } = createStore();
    store.start();

    store.reportSlow();

    expect(storedChoice()).toEqual({ mode: "2d", by: "check" });
  });

  it("keeps a lost context in memory only, until the visitor asks for 3D again", () => {
    const { store } = createStore();
    store.start();

    store.reportFailure("context-lost");

    expect(store.getSnapshot().contextLost).toBe(true);
    expect(storedChoice()).toBeNull();

    store.choose("3d");

    expect(store.getSnapshot().contextLost).toBe(false);
    expect(storedChoice()).toEqual({ mode: "3d", by: "visitor" });
  });

  it("keeps a renderer that could not start WebGL in memory only, until the visitor asks for 3D again", () => {
    const { store } = createStore();
    store.start();

    store.reportFailure("no-webgl");

    expect(store.getSnapshot().webglFailed).toBe(true);
    expect(storedChoice()).toBeNull();

    store.choose("3d");

    expect(store.getSnapshot().webglFailed).toBe(false);
    expect(storedChoice()).toEqual({ mode: "3d", by: "visitor" });
  });

  it("reads a blocked storage as no choice made", () => {
    const { store } = createStore({
      storage: () => {
        throw new DOMException("The operation is insecure.", "SecurityError");
      },
    });

    store.start();

    expect(store.getSnapshot().choice).toBeNull();
  });

  it("keeps a choice for the visit when the browser refuses to store it", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    const { store } = createStore();
    store.start();

    store.choose("2d");

    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "visitor" });
  });

  it("logs a refused write once a page however often it is tried, naming the key and not the choice", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    // A key of its own: an earlier refusal under the default key was already logged.
    const storageKey = "test:refused-box-view";
    const store = new BoxViewStore({
      storage: () => localStorage,
      storageKey,
      inspectDevice: () => STRONG,
    });
    store.start();

    store.choose("2d");
    store.choose("3d");
    store.reportSlow();

    const lines = warn.mock.calls
      .map(([line]) => String(line))
      .filter((line) => line.includes(storageKey));
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      level: "warn",
      message: "Browser storage write failed",
      storageKey,
    });
    expect(lines[0]).toContain("QuotaExceededError");
    expect(Object.keys(JSON.parse(lines[0] ?? "")).sort()).toEqual([
      "error",
      "level",
      "message",
      "storageKey",
      "time",
    ]);
  });

  it("logs once a page where the storage cannot be reached at all, however often a choice is kept", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const storageKey = "test:unreachable-box-view";
    const store = new BoxViewStore({
      storage: () => null,
      storageKey,
      inspectDevice: () => STRONG,
    });
    store.start();

    store.choose("2d");
    store.choose("3d");

    const lines = warn.mock.calls
      .map(([line]) => String(line))
      .filter((line) => line.includes(storageKey));
    expect(lines.map((line) => JSON.parse(line))).toEqual([
      {
        level: "warn",
        time: expect.any(String),
        message: "Browser storage write failed",
        storageKey,
      },
    ]);
  });

  it("takes a choice made in another tab again once the browser stores this tab's choices", () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    setItem.mockImplementationOnce(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    const { store } = createStore();
    store.start();
    const unsubscribe = store.subscribe(vi.fn());
    store.choose("2d");
    store.choose("3d");
    expect(storedChoice()).toEqual({ mode: "3d", by: "visitor" });

    // Another tab's probe found the device slow: a choice this tab never made itself.
    localStorage.setItem(
      BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "2d", by: "check" })
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: BOX_VIEW_STORAGE_KEY })
    );

    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "check" });
    unsubscribe();
  });

  it("takes a choice another tab stored after this tab's own store was refused", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    const { store } = createStore();
    store.start();
    const unsubscribe = store.subscribe(vi.fn());
    store.choose("2d");
    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "visitor" });

    localStorage.setItem(
      BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "3d", by: "visitor" })
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: BOX_VIEW_STORAGE_KEY })
    );

    expect(store.getSnapshot().choice).toEqual({ mode: "3d", by: "visitor" });
    unsubscribe();
  });

  it("keeps its own refused choice when another tab's change leaves no choice stored", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    const { store } = createStore();
    store.start();
    const unsubscribe = store.subscribe(vi.fn());
    store.choose("2d");

    localStorage.setItem(BOX_VIEW_STORAGE_KEY, "not a choice");
    window.dispatchEvent(
      new StorageEvent("storage", { key: BOX_VIEW_STORAGE_KEY })
    );

    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "visitor" });
    unsubscribe();
  });

  it("keeps a choice for the visit where there is no storage at all", () => {
    const { store } = createStore({ storage: () => null });
    store.start();

    store.choose("2d");

    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "visitor" });
  });

  it("takes a choice made in another tab", () => {
    const { store } = createStore();
    store.start();
    const unsubscribe = store.subscribe(vi.fn());

    localStorage.setItem(
      BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "2d", by: "visitor" })
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: BOX_VIEW_STORAGE_KEY })
    );

    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "visitor" });
    unsubscribe();
  });

  it("takes a choice another tab made while no viewer was listening, once one listens again", () => {
    const { store } = createStore();
    store.start();
    const unsubscribe = store.subscribe(vi.fn());
    unsubscribe();

    // The visitor navigated away; another tab chose the flat cover, and this tab never heard it.
    localStorage.setItem(
      BOX_VIEW_STORAGE_KEY,
      JSON.stringify({ mode: "2d", by: "visitor" })
    );
    window.dispatchEvent(
      new StorageEvent("storage", { key: BOX_VIEW_STORAGE_KEY })
    );
    const listener = vi.fn();
    const resubscribe = store.subscribe(listener);

    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "visitor" });
    expect(listener).toHaveBeenCalled();
    resubscribe();
  });

  it("keeps the same snapshot when a new listener finds the stored choice unchanged", () => {
    const { store } = createStore();
    store.start();
    store.choose("2d");
    const before = store.getSnapshot();

    const unsubscribe = store.subscribe(vi.fn());

    expect(store.getSnapshot()).toBe(before);
    unsubscribe();
  });

  it("forgets the choice when another tab clears the storage", () => {
    const { store } = createStore();
    store.start();
    const unsubscribe = store.subscribe(vi.fn());
    store.choose("2d");
    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "visitor" });

    localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));

    expect(store.getSnapshot().choice).toBeNull();
    unsubscribe();
  });

  it("ignores another tab's change to a key that is not the choice", () => {
    const { store } = createStore();
    store.start();
    const unsubscribe = store.subscribe(vi.fn());
    store.choose("2d");

    localStorage.removeItem(BOX_VIEW_STORAGE_KEY);
    window.dispatchEvent(new StorageEvent("storage", { key: "other-key" }));

    expect(store.getSnapshot().choice).toEqual({ mode: "2d", by: "visitor" });
    unsubscribe();
  });

  it("keeps its choices and verdicts under its own key, apart from another page kind's", () => {
    const otherKey = "meeplewall:collection-3d";
    const collection = new BoxViewStore({
      storage: () => localStorage,
      storageKey: otherKey,
      inspectDevice: () => STRONG,
    });
    const { store: game } = createStore();
    game.start();
    collection.start();

    collection.choose("2d");
    collection.reportSlow();
    collection.reportFailure("context-lost");

    expect(localStorage.getItem(otherKey)).toBe(
      JSON.stringify({ mode: "2d", by: "check" })
    );
    expect(storedChoice()).toBeNull();
    expect(game.getSnapshot()).toMatchObject({
      choice: null,
      contextLost: false,
    });

    const listener = vi.fn();
    const unsubscribe = game.subscribe(listener);
    localStorage.setItem(
      otherKey,
      JSON.stringify({ mode: "3d", by: "visitor" })
    );
    window.dispatchEvent(new StorageEvent("storage", { key: otherKey }));
    unsubscribe();

    expect(listener).not.toHaveBeenCalled();
  });
});
