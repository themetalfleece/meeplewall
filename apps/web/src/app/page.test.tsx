// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
vi.mock("@/lib/collection/curated-collections", () => ({
  CURATED_COLLECTIONS: [
    { username: "alice", blurb: "A curated shelf." },
    { username: "bob", blurb: "Another." },
  ],
}));

vi.stubEnv("SITE_URL", "https://shelf.example");

const { default: HomePage } = await import("./page");

describe("HomePage", () => {
  it("says what Meeplewall does, then shows the username field, the curated collections and the address hint", () => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => {
      root.render(<HomePage />);
    });

    expect(container.querySelector("h1")?.textContent).toBe(
      "Board game collections, shelved as boxes."
    );
    const field = container.querySelector("input");
    expect(field?.labels?.[0]?.textContent).toBe("BoardGameGeek username");
    expect(
      [...container.querySelectorAll("li a")].map((link) =>
        link.getAttribute("href")
      )
    ).toEqual(["/u/alice", "/u/bob"]);
    expect(container.querySelector("aside")?.textContent).toContain(
      "Replace boardgamegeek.com with shelf.example"
    );

    act(() => {
      root.unmount();
    });
  });
});
