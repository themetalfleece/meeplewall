// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const navigation = vi.hoisted((): { params: Record<string, string> } => ({
  params: { uId: "Alice" },
}));

vi.mock("next/navigation", () => ({
  useParams: () => navigation.params,
}));

const { SkipLink } = await import("./SkipLink.component");

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  document.body.replaceChildren();
});

function renderAt(params: Record<string, string>): HTMLAnchorElement {
  navigation.params = params;
  act(() => {
    root.render(<SkipLink />);
  });
  const link = container.querySelector("a");
  if (link === null) {
    throw new Error("No skip link");
  }

  return link;
}

describe("SkipLink", () => {
  it("moves focus to the games on a collection, writing no fragment into the address", () => {
    const view = document.createElement("div");
    view.id = "collection-view";
    view.tabIndex = -1;
    document.body.append(view);
    const link = renderAt({ uId: "Alice" });

    expect(link.textContent).toBe("Skip to the games");
    expect(link.getAttribute("href")).toBe("#collection-view");
    act(() => {
      link.click();
    });

    expect(document.activeElement).toBe(view);
    expect(window.location.hash).toBe("");
  });

  it("moves focus to the main content while the game's title has not streamed in", () => {
    const main = document.createElement("main");
    main.id = "main-content";
    main.tabIndex = -1;
    document.body.append(main);
    const link = renderAt({ uId: "Alice", gId: "13-catan" });

    expect(link.textContent).toBe("Skip to the game");
    act(() => {
      link.click();
    });

    expect(document.activeElement).toBe(main);
  });
});
