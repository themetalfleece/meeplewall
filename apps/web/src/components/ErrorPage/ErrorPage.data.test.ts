import { describe, expect, it } from "vitest";
import { readDigest } from "./ErrorPage.data";

describe("readDigest", () => {
  it("reads the digest Next puts on a server render's error", () => {
    const error = Object.assign(new Error("render failed"), {
      digest: "1234567890",
    });

    expect(readDigest(error)).toBe("1234567890");
  });

  it("answers null for an error with no digest, or a digest that is not text", () => {
    expect(readDigest(new Error("render failed"))).toBeNull();
    expect(
      readDigest(Object.assign(new Error("render failed"), { digest: 12 }))
    ).toBeNull();
  });

  it("answers null for a thrown value that is not an Error", () => {
    expect(readDigest({ digest: "1234567890" })).toBeNull();
    expect(readDigest("render failed")).toBeNull();
    expect(readDigest(undefined)).toBeNull();
  });
});
