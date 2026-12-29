// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { getByRole } from "@testing-library/dom";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ uId: "Alice", gId: "13-catan" }),
  useSearchParams: () => new URLSearchParams("sort=year&view=grid"),
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("@/lib/errors/logger.client", () => ({ logError: vi.fn() }));

const { default: CollectionGameError } = await import("./error");
const { RetryStatus } = await import(
  "@/components/RetryStatus/RetryStatus.component"
);

describe("CollectionGameError", () => {
  it("says the game could not be shown inside the game's pane, with no main of its own, Try again and the way back to the collection as the address had it", async () => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    const root = createRoot(container);
    const retry = vi.fn();

    await act(async () => {
      root.render(
        // Under the root layout's providers, as the boundary sits.
        <RetryStatus>
          <CollectionGameError
            error={new Error("render failed")}
            retry={retry}
          />
        </RetryStatus>
      );
    });

    expect(container.querySelector("main")).toBeNull();
    const pane = container.querySelector<HTMLElement>("[data-game-pane]");
    expect(pane?.querySelector("h1")?.textContent).toBe(
      "This game could not be shown"
    );
    expect(
      getByRole(pane ?? container, "link", {
        name: "Back to Alice’s collection",
      }).getAttribute("href")
    ).toBe("/u/Alice?sort=year&view=grid");
    await act(async () => {
      getByRole(pane ?? container, "button", { name: "Try again" }).click();
    });
    expect(retry).toHaveBeenCalledTimes(1);
    act(() => {
      root.unmount();
    });
  });
});
