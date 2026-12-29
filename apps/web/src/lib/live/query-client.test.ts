// @vitest-environment jsdom
import { MutationObserver, onlineManager } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { getQueryClient } from "./query-client";

describe("getQueryClient", () => {
  it("reuses one client in the browser", () => {
    expect(getQueryClient()).toBe(getQueryClient());
  });

  it("fails a start request made offline at once, rather than hold it until the connection returns", async () => {
    onlineManager.setOnline(false);
    try {
      const request = new MutationObserver(getQueryClient(), {
        mutationFn: () => Promise.reject(new Error("Offline")),
      });

      await expect(request.mutate()).rejects.toThrow("Offline");
    } finally {
      onlineManager.setOnline(true);
    }
  });

  it("creates a new client for each server render", () => {
    vi.stubGlobal("window", undefined);
    try {
      expect(getQueryClient()).not.toBe(getQueryClient());
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
