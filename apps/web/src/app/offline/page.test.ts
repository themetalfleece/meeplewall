import { describe, expect, it } from "vitest";
import { metadata } from "./page";

describe("the /offline page", () => {
  it("asks search engines not to index it", () => {
    expect(metadata.robots).toEqual({ index: false });
  });
});
