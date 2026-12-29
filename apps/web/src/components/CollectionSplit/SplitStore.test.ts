// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPLIT_STORAGE_KEY } from "./CollectionSplit.constants";
import type { SplitCookieJar } from "./CollectionSplit.types";
import { SplitStore } from "./SplitStore";

/** A page's cookies, as `document.cookie` holds them: each write sets one by its name. */
function cookieJar(initial = ""): SplitCookieJar & { writes: string[] } {
  const values = new Map<string, string>();
  for (const pair of initial.split(";").filter((part) => part.includes("="))) {
    const [name = "", value = ""] = pair.trim().split("=");
    values.set(name, value);
  }
  const writes: string[] = [];

  return {
    writes,
    read: () =>
      [...values].map(([name, value]) => `${name}=${value}`).join("; "),
    write: (assignment) => {
      writes.push(assignment);
      const [pair = ""] = assignment.split(";");
      const [name = "", value = ""] = pair.split("=");
      values.set(name, value);
    },
  };
}

function createStore({
  storage = () => localStorage,
  cookies = cookieJar(),
}: {
  storage?: () => Storage | null;
  cookies?: SplitCookieJar;
} = {}) {
  return new SplitStore({ storage, cookies });
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("SplitStore", () => {
  it("leaves the server's share to the cookie's style rule", () => {
    expect(SplitStore.getServerSnapshot()).toBeNull();
  });

  it("starts at the default share with none stored", () => {
    expect(createStore().getSnapshot()).toBe(50);
  });

  it("starts at the stored share", () => {
    localStorage.setItem(SPLIT_STORAGE_KEY, "62.5");

    expect(createStore().getSnapshot()).toBe(62.5);
  });

  it("starts at the cookie's share where storage keeps none", () => {
    const store = createStore({
      cookies: cookieJar("theme=dark; meeplewall-split=41"),
    });

    expect(store.getSnapshot()).toBe(41);
  });

  it("writes a share kept in storage alone into the cookie once, so the server opens the next page at it", () => {
    localStorage.setItem(SPLIT_STORAGE_KEY, "62.5");
    const cookies = cookieJar("theme=dark");
    const store = createStore({ cookies });

    expect(store.getSnapshot()).toBe(62.5);
    store.getSnapshot();

    expect(cookies.writes).toEqual([
      "meeplewall-split=62.5; Path=/; Max-Age=31536000; SameSite=Lax",
    ]);
  });

  it("writes storage's share over a cookie holding another, so the server stops opening the pane at the stale one", () => {
    localStorage.setItem(SPLIT_STORAGE_KEY, "62.5");
    const cookies = cookieJar("meeplewall-split=41");

    expect(createStore({ cookies }).getSnapshot()).toBe(62.5);
    expect(cookies.writes).toEqual([
      "meeplewall-split=62.5; Path=/; Max-Age=31536000; SameSite=Lax",
    ]);
  });

  it("writes no cookie where the cookie already holds storage's share", () => {
    localStorage.setItem(SPLIT_STORAGE_KEY, "62.5");
    const cookies = cookieJar("meeplewall-split=62.5");

    expect(createStore({ cookies }).getSnapshot()).toBe(62.5);
    expect(cookies.writes).toEqual([]);
  });

  it("ignores a stored value that is not a share 30 to 70", () => {
    localStorage.setItem(SPLIT_STORAGE_KEY, "95");

    expect(
      createStore({ cookies: cookieJar("meeplewall-split=80") }).getSnapshot()
    ).toBe(50);
  });

  it("starts at the default share where storage and cookies are blocked or throw", () => {
    const blocked = createStore({ storage: () => null });
    const throwing = createStore({
      storage: () => {
        throw new Error("SecurityError");
      },
      cookies: {
        read: () => {
          throw new Error("SecurityError");
        },
        write: () => undefined,
      },
    });

    expect(blocked.getSnapshot()).toBe(50);
    expect(throwing.getSnapshot()).toBe(50);
  });

  it("moves the share for its listeners without storing it", () => {
    const cookies = cookieJar();
    const store = createStore({ cookies });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.set(57.34);

    expect(store.getSnapshot()).toBe(57.3);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(SPLIT_STORAGE_KEY)).toBeNull();
    expect(cookies.writes).toEqual([]);

    store.set(57.3);
    unsubscribe();
    store.set(60);

    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the share in storage and in a year's cookie for the whole site once saved", () => {
    const cookies = cookieJar();
    const store = createStore({ cookies });

    store.set(41);
    store.save();

    expect(localStorage.getItem(SPLIT_STORAGE_KEY)).toBe("41");
    expect(cookies.writes).toEqual([
      "meeplewall-split=41; Path=/; Max-Age=31536000; SameSite=Lax",
    ]);
  });

  it("logs a refused write once a page however often it is tried, naming the key and not the share", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Quota exceeded", "QuotaExceededError");
    });
    // A key of its own: an earlier refusal under the default key was already logged.
    const storageKey = "test:refused-split";
    const store = new SplitStore({
      storage: () => localStorage,
      storageKey,
      cookies: cookieJar(),
    });

    for (const share of [37, 52, 68]) {
      store.set(share);
      store.save();
    }

    const lines = warn.mock.calls
      .map(([line]) => String(line))
      .filter((line) => line.includes(storageKey));
    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "")).toMatchObject({
      level: "warn",
      message: "Browser storage write failed",
      storageKey,
    });
    expect(Object.keys(JSON.parse(lines[0] ?? "")).sort()).toEqual([
      "error",
      "level",
      "message",
      "storageKey",
      "time",
    ]);
  });

  it("logs once a page where the storage cannot be reached at all, however often the share is kept", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const storageKey = "test:unreachable-split";
    const store = new SplitStore({
      storage: () => null,
      storageKey,
      cookies: cookieJar(),
    });

    for (const share of [37, 52]) {
      store.set(share);
      store.save();
    }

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

  it("keeps the share for the visit when both writes are refused", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    const store = createStore({
      cookies: {
        read: () => "",
        write: () => {
          throw new Error("SecurityError");
        },
      },
    });

    store.set(66);

    expect(() => store.save()).not.toThrow();
    expect(store.getSnapshot()).toBe(66);
  });
});
