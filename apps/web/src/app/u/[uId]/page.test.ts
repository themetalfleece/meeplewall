import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/collection/collection-metadata", () => ({
  collectionMetadata: vi.fn(),
}));

const { generateMetadata } = await import("./page");
const { collectionMetadata } = await import(
  "@/lib/collection/collection-metadata"
);

afterEach(() => {
  vi.resetAllMocks();
});

describe("CollectionPage's metadata", () => {
  it("titles a username that cannot be one as not found, leaving the noindex to Next's not-found tag", async () => {
    expect(
      await generateMetadata({
        params: Promise.resolve({ uId: "a!b" }),
        searchParams: Promise.resolve({}),
      })
    ).toEqual({ title: "Collection not found" });
    expect(collectionMetadata).not.toHaveBeenCalled();
  });
});
