import { describe, expect, it } from "vitest";
import { findStyleProblems } from "./check-styles.mts";

describe("findStyleProblems", () => {
  it("reports a prefixed property without its standard one", () => {
    expect(
      findStyleProblems({
        file: "a.module.css",
        css: ".title {\n  -webkit-line-clamp: 2;\n}",
      })
    ).toEqual([
      "a.module.css:2 Also define the standard property 'line-clamp' for compatibility",
    ]);
  });

  it("leaves both together alone, and what CSS Modules adds", () => {
    const css =
      ".title { composes: base; -webkit-line-clamp: 2; line-clamp: 2; }";
    expect(findStyleProblems({ file: "a.module.css", css })).toEqual([]);
  });
});
