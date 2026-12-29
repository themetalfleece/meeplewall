import { afterEach, describe, expect, it, vi } from "vitest";
import {
  type CollectionQuery,
  DEFAULT_COLLECTION_QUERY,
} from "./collection-state";

const mocks = vi.hoisted(() => ({
  loadCollectionIndexable: vi.fn(),
  connection: vi.fn(),
}));

vi.mock("./collections", () => ({
  loadCollectionIndexable: mocks.loadCollectionIndexable,
}));
vi.mock("next/server", () => ({ connection: mocks.connection }));

const { collectionMetadata } = await import("./collection-metadata");

afterEach(() => {
  vi.resetAllMocks();
});

function query(overrides: Partial<CollectionQuery> = {}): CollectionQuery {
  return { ...DEFAULT_COLLECTION_QUERY, ...overrides };
}

describe("collectionMetadata", () => {
  it("titles an indexable collection and points its canonical URL at the bare address", async () => {
    mocks.loadCollectionIndexable.mockResolvedValue(true);
    const state = query({ shelves: ["owned", "wishlist"], view: "grid" });

    expect(
      await collectionMetadata({ username: "first last", query: state })
    ).toEqual({
      title: "first last's collection",
      description: "first last's board game collection from BoardGameGeek.",
      alternates: { canonical: "/u/first%20last" },
      openGraph: {
        title: "first last's collection",
        description: "first last's board game collection from BoardGameGeek.",
        url: "/u/first%20last",
        siteName: "Meeplewall",
        type: "website",
      },
      twitter: {
        card: "summary_large_image",
        title: "first last's collection",
        description: "first last's board game collection from BoardGameGeek.",
      },
    });
    expect(mocks.loadCollectionIndexable).toHaveBeenCalledWith({
      username: "first last",
      query: state,
    });
    expect(mocks.connection).toHaveBeenCalled();
  });

  it("marks a collection the reads say not to index as noindex, keeping the canonical URL", async () => {
    mocks.loadCollectionIndexable.mockResolvedValue(false);

    expect(
      await collectionMetadata({
        username: "alice",
        query: query({ search: "catan" }),
      })
    ).toEqual({
      title: "alice's collection",
      description: "alice's board game collection from BoardGameGeek.",
      alternates: { canonical: "/u/alice" },
      openGraph: {
        title: "alice's collection",
        description: "alice's board game collection from BoardGameGeek.",
        url: "/u/alice",
        siteName: "Meeplewall",
        type: "website",
      },
      twitter: {
        card: "summary_large_image",
        title: "alice's collection",
        description: "alice's board game collection from BoardGameGeek.",
      },
      robots: { index: false },
    });
  });
});
