// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  requestTurnstileToken,
  TurnstileError,
  waitForTurnstile,
} from "./Turnstile.data";
import type { TurnstileApi, TurnstileRenderOptions } from "./Turnstile.types";

/** A stand-in for Cloudflare's API that records each widget and lets the test settle it. */
function fakeTurnstile() {
  const widgets = new Map<string, TurnstileRenderOptions>();
  const removed: string[] = [];
  const executed: string[] = [];
  const api: TurnstileApi = {
    render: (_container, options) => {
      const id = `widget-${widgets.size + 1}`;
      widgets.set(id, options);
      return id;
    },
    execute: (widget) => {
      executed.push(widget);
    },
    remove: (widget) => {
      removed.push(widget);
    },
  };
  function options(): TurnstileRenderOptions {
    const last = [...widgets.values()].at(-1);
    if (last === undefined) {
      throw new Error("No widget was rendered");
    }
    return last;
  }
  return { api, widgets, removed, executed, options };
}

afterEach(() => {
  vi.useRealTimers();
});

function request(api: TurnstileApi, host = document.createElement("div")) {
  const onInteractive = vi.fn();
  const onInteractiveEnd = vi.fn();
  const leaving = new AbortController();
  const token = requestTurnstileToken({
    api,
    place: {
      actions: "any",
      host,
      onInteractive,
      onInteractiveEnd,
      signal: leaving.signal,
    },
    siteKey: "site-key",
    action: "sync",
    mayTakeFocus: true,
  });
  return { token, host, leaving, onInteractive, onInteractiveEnd };
}

describe("requestTurnstileToken", () => {
  it("renders an invisible widget for the action, runs it, and resolves with its token", async () => {
    const turnstile = fakeTurnstile();
    const { token, host } = request(turnstile.api);

    expect(turnstile.options()).toMatchObject({
      sitekey: "site-key",
      action: "sync",
      appearance: "interaction-only",
      execution: "execute",
    });
    expect(turnstile.executed).toEqual(["widget-1"]);
    turnstile.options().callback("the-token");

    expect(await token).toBe("the-token");
    expect(turnstile.removed).toEqual(["widget-1"]);
    expect(host.childElementCount).toBe(0);
  });

  it("rejects when the check errors, times out, or the browser is unsupported", async () => {
    for (const settle of [
      (options: TurnstileRenderOptions) => options["error-callback"]("300030"),
      (options: TurnstileRenderOptions) => options["timeout-callback"](),
      (options: TurnstileRenderOptions) => options["unsupported-callback"](),
    ]) {
      const turnstile = fakeTurnstile();
      const { token } = request(turnstile.api);
      settle(turnstile.options());

      await expect(token).rejects.toBeInstanceOf(TurnstileError);
      expect(turnstile.removed).toEqual(["widget-1"]);
    }
  });

  it("reports a shown challenge once, and its end only as the widget goes", async () => {
    const turnstile = fakeTurnstile();
    const { token, onInteractive, onInteractiveEnd } = request(turnstile.api);

    turnstile.options()["before-interactive-callback"]();
    turnstile.options()["before-interactive-callback"]();
    expect(onInteractive).toHaveBeenCalledTimes(1);
    expect(onInteractive).toHaveBeenCalledWith({ mayTakeFocus: true });
    expect(onInteractiveEnd).not.toHaveBeenCalled();
    turnstile.options().callback("the-token");
    await token;

    expect(onInteractiveEnd).toHaveBeenCalledTimes(1);
  });

  it("rejects and removes its widget when its place leaves the page", async () => {
    const turnstile = fakeTurnstile();
    const { token, leaving } = request(turnstile.api);
    leaving.abort();

    await expect(token).rejects.toBeInstanceOf(TurnstileError);
    expect(turnstile.removed).toEqual(["widget-1"]);
  });

  it("rejects when the widget does not render", async () => {
    const turnstile = fakeTurnstile();
    turnstile.api.render = () => undefined;

    await expect(request(turnstile.api).token).rejects.toBeInstanceOf(
      TurnstileError
    );
  });
});

describe("waitForTurnstile", () => {
  it("resolves with the API once the script has loaded", async () => {
    const { api } = fakeTurnstile();

    expect(
      await waitForTurnstile({ loaded: Promise.resolve(api), timeoutMs: 1000 })
    ).toBe(api);
  });

  it("rejects when the script failed to load", async () => {
    await expect(
      waitForTurnstile({
        loaded: Promise.reject(new TurnstileError("blocked")),
        timeoutMs: 1000,
      })
    ).rejects.toThrow("blocked");
  });

  it("rejects when the script has not loaded within the timeout", async () => {
    vi.useFakeTimers();
    const waiting = waitForTurnstile({
      loaded: new Promise(() => undefined),
      timeoutMs: 1000,
    });
    const settled = expect(waiting).rejects.toThrow("the script did not load");

    await vi.advanceTimersByTimeAsync(1000);

    await settled;
  });
});
