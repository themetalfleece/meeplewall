// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("next/navigation", () => ({
  useParams: () => ({ uId: "Alice", gId: "foo" }),
  useSearchParams: () => new URLSearchParams("sort=year"),
  useRouter: () => ({ push: vi.fn() }),
}));

const { default: CollectionGameNotFound } = await import("./not-found");

describe("CollectionGameNotFound", () => {
  it("says the game is not here inside the game's pane, with no main of its own, and links back to the collection", async () => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    const root = createRoot(container);

    await act(async () => {
      root.render(<CollectionGameNotFound />);
    });

    expect(container.querySelector("main")).toBeNull();
    expect(container.querySelector("[data-game-pane] h1")?.textContent).toBe(
      "Game not found"
    );
    expect(container.querySelector("a")?.getAttribute("href")).toBe(
      "/u/Alice?sort=year"
    );
    act(() => {
      root.unmount();
    });
  });
});
