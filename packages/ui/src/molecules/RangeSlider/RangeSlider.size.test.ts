import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SEMANTIC_SIZES = join(
  import.meta.dirname,
  "../../Theme/sizes/semantic.css"
);

describe("RangeSlider's thumb size", () => {
  it("is at least 24 px, the smallest target WCAG 2.5.8 allows", () => {
    const declared = /--ds-slider-thumb-size:\s*(\d+)px;/.exec(
      readFileSync(SEMANTIC_SIZES, "utf8")
    );

    expect(Number(declared?.[1])).toBeGreaterThanOrEqual(24);
  });
});
