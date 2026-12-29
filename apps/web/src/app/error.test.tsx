// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { getByRole } from "@testing-library/dom";
import { describe, expect, it, vi } from "vitest";

// Marks a client navigation, which would leave the boundary up on a failed home page.
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href} data-client-navigation="">
      {children}
    </a>
  ),
}));
vi.mock("@/lib/errors/logger.client", () => ({ logError: vi.fn() }));

const { default: RootError } = await import("./error");
const { RetryStatus } = await import(
  "@/components/RetryStatus/RetryStatus.component"
);

describe("RootError", () => {
  it("says the page could not be shown, as the page's main, titled for it, with Try again and a plain link home", async () => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    const retry = vi.fn();
    // The failed route's metadata title, which Next leaves in the head.
    const routeTitle = document.createElement("title");
    routeTitle.textContent = "Alice's collection | Meeplewall";
    document.head.append(routeTitle);

    await act(async () => {
      root.render(
        // Under the root layout's providers, as the boundary sits.
        <RetryStatus>
          <RootError error={new Error("render failed")} retry={retry} />
        </RetryStatus>
      );
    });

    const titles = document.head.querySelectorAll("title");
    expect(titles).toHaveLength(2);
    expect(titles[0]?.textContent).toBe("Something went wrong | Meeplewall");
    expect(document.title).toBe("Something went wrong | Meeplewall");
    const main = container.querySelector("main");
    expect(main?.id).toBe("main-content");
    expect(
      getByRole(main ?? container, "heading", { level: 1 }).textContent
    ).toBe("Something went wrong");
    expect(main?.textContent).toContain("This page could not be shown.");
    const home = getByRole(container, "link", {
      name: "Back to the home page",
    });
    expect(home.getAttribute("href")).toBe("/");
    expect(home.hasAttribute("data-client-navigation")).toBe(false);
    await act(async () => {
      getByRole(container, "button", { name: "Try again" }).click();
    });
    expect(retry).toHaveBeenCalledTimes(1);
    act(() => {
      root.unmount();
    });
    container.remove();
    routeTitle.remove();
  });
});
