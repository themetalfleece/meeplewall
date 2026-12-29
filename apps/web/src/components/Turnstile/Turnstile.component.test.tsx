// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { TurnstileAction } from "@/lib/security/turnstile";
import type {
  GetTurnstileToken,
  TurnstileApi,
  TurnstileRenderOptions,
} from "./Turnstile.types";

const SCRIPT_URL =
  "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

const { BotCheck, TurnstileProvider } = await import("./Turnstile.component");
const { useTurnstileToken } = await import("./Turnstile.hooks");

let container: HTMLDivElement;
let root: Root;
let getToken: GetTurnstileToken | undefined;
let rendered: TurnstileRenderOptions[];
let slots: (string | HTMLElement)[] = [];

function TokenProbe() {
  getToken = useTurnstileToken();
  return null;
}

const api: TurnstileApi = {
  render: (slot, options) => {
    slots.push(slot);
    rendered.push(options);
    return `widget-${rendered.length}`;
  },
  execute: () => undefined,
  remove: () => undefined,
};

function lastWidget(): TurnstileRenderOptions {
  const widget = rendered.at(-1);
  if (widget === undefined) {
    throw new Error("No widget was rendered");
  }
  return widget;
}

/** Asks the probe's getter for a token, which renders the script on its first call. */
function askToken(): Promise<string> {
  const getter = getToken;
  if (getter === undefined) {
    throw new Error("The probe did not render");
  }
  let token: Promise<string> = Promise.reject(new Error("Not asked"));
  token.catch(() => undefined);
  act(() => {
    token = getter("refresh");
  });
  return token;
}

/** The Turnstile scripts on the page; jsdom fetches none, so each test settles them. */
function scripts(): HTMLScriptElement[] {
  return [
    ...document.head.querySelectorAll<HTMLScriptElement>(
      `script[src="${SCRIPT_URL}"]`
    ),
  ];
}

/** Has the page's script finish loading, defining `api`, or fail to load. */
function settleScript(outcome: "load" | "error") {
  const [element] = scripts();
  if (element === undefined) {
    throw new Error("No script was added");
  }
  if (outcome === "load") {
    window.turnstile = api;
  }
  act(() => {
    element.dispatchEvent(new Event(outcome));
  });
}

/** Asks for a token, then has the script load with `api`. */
function askTokenOnceReady(): Promise<string> {
  const token = askToken();
  settleScript("load");
  return token;
}

const REFRESH_ACTIONS = ["refresh"] as const;
const GAME_ACTIONS = ["game"] as const;

/** Renders the probe with the given places before it; jsdom lays nothing out, so `inView` says. */
function renderPlaces(
  places: { actions: readonly TurnstileAction[]; inView: boolean }[]
) {
  act(() => {
    root.render(
      <TurnstileProvider>
        {places.map(({ actions, inView }) => (
          <div key={actions.join()} data-place={actions.join()}>
            <BotCheck actions={actions} />
            {inView && <i data-in-view="" />}
          </div>
        ))}
        <TokenProbe />
      </TurnstileProvider>
    );
  });
  vi.spyOn(Element.prototype, "getClientRects").mockImplementation(function (
    this: Element
  ) {
    const isInView =
      this.closest("[data-place]")?.querySelector("[data-in-view]") != null;
    const rects = isInView ? [new DOMRect()] : [];
    return Object.assign(rects, { item: () => null });
  });
}

/** The place whose region shows the challenge: its actions, or "page end". */
function challengePlace(): string | undefined {
  const heading = container.querySelector("h2");
  if (heading === null) {
    return undefined;
  }

  return (
    heading.closest("[data-place]")?.getAttribute("data-place") ?? "page end"
  );
}

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  // jsdom has none.
  Element.prototype.scrollIntoView = () => undefined;
});

beforeEach(() => {
  rendered = [];
  slots = [];
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root.render(
      <TurnstileProvider>
        <TokenProbe />
      </TurnstileProvider>
    );
  });
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  Reflect.deleteProperty(window, "turnstile");
  for (const element of scripts()) {
    element.remove();
  }
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("BotCheck", () => {
  async function showChallenge(): Promise<Promise<string>[]> {
    const token = askTokenOnceReady();
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(1);
    });
    act(() => lastWidget()["before-interactive-callback"]());
    return [token];
  }

  it("shows a challenge in the place of the action that asked, not at the page's end", async () => {
    renderPlaces([
      { actions: GAME_ACTIONS, inView: true },
      { actions: REFRESH_ACTIONS, inView: true },
    ]);
    const [token] = await showChallenge();

    expect(challengePlace()).toBe("refresh");
    expect(document.activeElement?.closest("[data-place]")).not.toBeNull();
    act(() => lastWidget().callback("the-token"));
    expect(await token).toBe("the-token");
    expect(challengePlace()).toBeUndefined();
  });

  it("shows a challenge at the page's end when its place is not rendered", async () => {
    renderPlaces([{ actions: REFRESH_ACTIONS, inView: false }]);
    const [token] = await showChallenge();

    expect(challengePlace()).toBe("page end");
    act(() => lastWidget().callback("the-token"));
    await token;
  });

  it("asks again at the page's end, taking no focus, when its place leaves before the check settles", async () => {
    renderPlaces([{ actions: REFRESH_ACTIONS, inView: true }]);
    const [token] = await showChallenge();

    renderPlaces([]);
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(2);
    });
    act(() => lastWidget()["before-interactive-callback"]());
    expect(challengePlace()).toBe("page end");
    expect(document.activeElement).toBe(document.body);
    act(() => lastWidget().callback("second-token"));
    expect(await token).toBe("second-token");
  });

  it("takes no focus at the page's end when its place leaves while the script loads", async () => {
    renderPlaces([{ actions: REFRESH_ACTIONS, inView: true }]);
    const token = askToken();
    renderPlaces([]);
    settleScript("load");
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(1);
    });
    act(() => lastWidget()["before-interactive-callback"]());

    expect(challengePlace()).toBe("page end");
    expect(document.activeElement).toBe(document.body);
    act(() => lastWidget().callback("the-token"));
    expect(await token).toBe("the-token");
  });

  it("takes focus off the region when nothing had it before the challenge", async () => {
    renderPlaces([{ actions: REFRESH_ACTIONS, inView: true }]);
    const [token] = await showChallenge();
    expect(document.activeElement).not.toBe(document.body);
    act(() => lastWidget().callback("the-token"));
    await token;

    expect(document.activeElement).toBe(document.body);
  });

  it("keeps showing a challenge while another in the same place settles", async () => {
    renderPlaces([{ actions: REFRESH_ACTIONS, inView: true }]);
    const first = askToken();
    const second = askTokenOnceReady();
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(2);
    });
    act(() => rendered[0]?.["before-interactive-callback"]());
    act(() => rendered[1]?.["before-interactive-callback"]());

    act(() => rendered[0]?.callback("one"));
    await first;
    expect(challengePlace()).toBe("refresh");
    act(() => rendered[1]?.callback("two"));
    await second;
    expect(challengePlace()).toBeUndefined();
  });
});

describe("TurnstileProvider", () => {
  it("loads no script on mount, a component calling the token hook included", () => {
    expect(getToken).toBeDefined();
    expect(scripts()).toHaveLength(0);
  });

  it("loads Cloudflare's script for explicit rendering on the getter's first call", () => {
    const token = askToken();
    token.catch(() => undefined);

    expect(scripts()).toHaveLength(1);
    expect(scripts()[0]?.async).toBe(true);
  });

  it("hands out a fresh token for the asked action once the script is ready", async () => {
    const token = askTokenOnceReady();
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(1);
    });
    expect(lastWidget().action).toBe("refresh");
    act(() => lastWidget().callback("the-token"));

    expect(await token).toBe("the-token");
  });

  it("shows a challenge in a labelled region and moves focus to it", async () => {
    const token = askTokenOnceReady();
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(1);
    });

    act(() => lastWidget()["before-interactive-callback"]());

    const region = container.querySelector("section");
    const heading = container.querySelector("h2");
    expect(heading?.textContent).toBe("Bot check");
    expect(region?.getAttribute("aria-labelledby")).toBe(heading?.id);
    expect(document.activeElement).toBe(region);

    act(() => lastWidget().callback("the-token"));
    await token;
    expect(container.querySelector("h2")).toBeNull();
  });

  it("names its region by no id while no challenge shows its heading", async () => {
    const region = container.querySelector("section");
    expect(region?.hasAttribute("aria-labelledby")).toBe(false);

    const token = askTokenOnceReady();
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(1);
    });
    act(() => lastWidget()["before-interactive-callback"]());
    act(() => lastWidget().callback("the-token"));
    await token;

    expect(region?.hasAttribute("aria-labelledby")).toBe(false);
  });

  it("gives focus back to the element that had it once the challenge is settled", async () => {
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    const token = askTokenOnceReady();
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(1);
    });

    act(() => lastWidget()["before-interactive-callback"]());
    expect(document.activeElement).toBe(container.querySelector("section"));
    act(() => lastWidget().callback("the-token"));
    await token;

    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it("gives focus back when the visitor was inside the challenge as it closed", async () => {
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    const token = askTokenOnceReady();
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(1);
    });

    act(() => lastWidget()["before-interactive-callback"]());
    const slot = slots.at(-1);
    if (!(slot instanceof HTMLElement)) {
      throw new Error("The widget was not rendered into an element");
    }
    const insideChallenge = document.createElement("input");
    slot.append(insideChallenge);
    insideChallenge.focus();
    act(() => lastWidget().callback("the-token"));
    await token;

    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it("takes focus off the region when the element that had it is gone", async () => {
    const button = document.createElement("button");
    document.body.append(button);
    button.focus();
    const token = askTokenOnceReady();
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(1);
    });

    act(() => lastWidget()["before-interactive-callback"]());
    button.remove();
    act(() => lastWidget().callback("the-token"));
    await token;

    expect(document.activeElement).toBe(document.body);
  });

  it("rejects a token request when the script failed to load, and loads it afresh for the next", async () => {
    const token = askToken();
    settleScript("error");

    await expect(token).rejects.toThrow("the script failed to load");
    expect(scripts()).toHaveLength(0);

    const retried = askToken();
    expect(scripts()).toHaveLength(1);
    settleScript("load");
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(1);
    });
    act(() => lastWidget().callback("the-token"));
    expect(await retried).toBe("the-token");
  });

  it("adds the script once for requests made while it loads", async () => {
    const first = askToken();
    const second = askToken();

    expect(scripts()).toHaveLength(1);
    settleScript("load");
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(2);
    });
    act(() => rendered[0]?.callback("one"));
    act(() => rendered[1]?.callback("two"));
    expect([await first, await second]).toEqual(["one", "two"]);
  });

  it("leaves focus in a field the visitor is typing in when a challenge shows", async () => {
    const field = document.createElement("input");
    document.body.append(field);
    field.focus();
    const token = askTokenOnceReady();
    await vi.waitFor(() => {
      expect(rendered).toHaveLength(1);
    });

    act(() => lastWidget()["before-interactive-callback"]());

    expect(container.querySelector("h2")?.textContent).toBe("Bot check");
    expect(document.activeElement).toBe(field);
    act(() => lastWidget().callback("the-token"));
    await token;
    expect(document.activeElement).toBe(field);
    field.remove();
  });

  it("rejects a token request when the script never loads, and loads it afresh for the next", async () => {
    vi.useFakeTimers();
    const token = askToken();
    const settled = expect(token).rejects.toThrow("the script did not load");
    const [hung] = scripts();

    await act(() => vi.advanceTimersByTimeAsync(10_000));

    await settled;
    expect(scripts()).toHaveLength(0);
    // A script runs only in the document it was added to, so a late arrival runs nothing.
    expect(hung?.ownerDocument).not.toBe(document);
    const retried = askToken();
    expect(scripts()).toHaveLength(1);
    settleScript("load");
    await act(() => vi.advanceTimersByTimeAsync(0));
    expect(rendered).toHaveLength(1);
    act(() => lastWidget().callback("the-token"));
    expect(await retried).toBe("the-token");
  });
});
