// @vitest-environment jsdom

import { act, type ReactNode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/components/CollectionNav/CollectionNav.component", () => ({
  CollectionNav: () => <nav data-part="nav" />,
}));
vi.mock("@/components/CollectionNav/CollectionNavSkeleton.component", () => ({
  CollectionNavSkeleton: () => <div data-part="nav-skeleton" />,
}));
vi.mock("@/components/CollectionNav/CollectionPager.component", () => ({
  CollectionPager: () => <nav data-part="pager" />,
}));
vi.mock("@/components/CollectionNav/CollectionPagerSkeleton.component", () => ({
  CollectionPagerSkeleton: () => <div data-part="pager-skeleton" />,
}));
vi.mock("@/components/GameSection/CollectionGameSection.component", () => ({
  CollectionGameSection: () => <section data-part="game" />,
}));
vi.mock("@/components/GameSection/GameSectionSkeleton.component", () => ({
  GameSectionSkeleton: () => <div data-part="game-skeleton" />,
}));
vi.mock("@/components/CollectionSplit/GamePane.component", () => ({
  GamePane: ({ children }: { children: ReactNode }) => (
    <div data-pane="">{children}</div>
  ),
}));
vi.mock("@/components/CollectionSplit/GameRegion.component", () => ({
  GameRegion: ({ children }: { children: ReactNode }) => (
    <section aria-label="Game">{children}</section>
  ),
}));
vi.mock("@/lib/game/game-metadata", () => ({
  collectionGameMetadata: vi.fn(),
}));

const { default: CollectionGamePage, generateMetadata } = await import(
  "./page"
);
const { collectionGameMetadata } = await import("@/lib/game/game-metadata");
const { GamePane } = await import(
  "@/components/CollectionSplit/GamePane.component"
);

const PROPS = {
  params: Promise.resolve({ uId: "alice", gId: "13-catan" }),
  searchParams: Promise.resolve({}),
};

function partsIn(markup: Element): (string | null)[] {
  return [...markup.querySelectorAll("[data-part]")].map((part) =>
    part.getAttribute("data-part")
  );
}

describe("CollectionGamePage's metadata", () => {
  it("reads the collection's state from the address, for a search or a filter to make the page noindex", async () => {
    await generateMetadata({
      params: Promise.resolve({ uId: "alice", gId: "13-catan" }),
      searchParams: Promise.resolve({ q: "catan", sort: "year" }),
    });

    expect(collectionGameMetadata).toHaveBeenCalledWith(
      expect.objectContaining({
        segment: "13-catan",
        username: "alice",
        query: expect.objectContaining({ search: "catan", sort: "year" }),
      })
    );
  });
});

describe("CollectionGamePage", () => {
  it("streams the nav, the game and the pager under one boundary in the game's pane, so none shows before the others", () => {
    const page = CollectionGamePage(PROPS);
    const boundaries = [page.props.children].flat();

    expect(page.type).toBe(GamePane);
    expect(boundaries).toHaveLength(1);
    expect(boundaries[0]?.type).toBe(Suspense);
  });

  it("holds the nav, the game and the pager in one region, the skeletons outside it", () => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    const page = CollectionGamePage(PROPS);
    const [boundary] = [page.props.children].flat();
    const content = document.createElement("div");
    const fallback = document.createElement("div");
    const contentRoot = createRoot(content);
    const fallbackRoot = createRoot(fallback);

    act(() => {
      contentRoot.render(page);
      fallbackRoot.render(boundary.props.fallback);
    });

    expect(partsIn(content.querySelector("section") ?? content)).toEqual([
      "nav",
      "game",
      "pager",
    ]);
    expect(fallback.querySelector("section")).toBeNull();
    act(() => {
      contentRoot.unmount();
      fallbackRoot.unmount();
    });
  });

  it("stands the nav's skeleton above the game section's and the pager's after it while they stream, then the pager after the game", () => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
    const page = CollectionGamePage(PROPS);
    const [boundary] = [page.props.children].flat();
    const fallback = document.createElement("div");
    const content = document.createElement("div");
    const fallbackRoot = createRoot(fallback);
    const contentRoot = createRoot(content);

    act(() => {
      fallbackRoot.render(boundary.props.fallback);
      contentRoot.render(page);
    });

    expect(partsIn(fallback)).toEqual([
      "nav-skeleton",
      "game-skeleton",
      "pager-skeleton",
    ]);
    expect(partsIn(content)).toEqual(["nav", "game", "pager"]);
    act(() => {
      fallbackRoot.unmount();
      contentRoot.unmount();
    });
  });
});
