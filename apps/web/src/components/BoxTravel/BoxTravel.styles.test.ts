import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function read(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8").replaceAll(
    /\/\*[\s\S]*?\*\//g,
    ""
  );
}

/** The declarations of every rule whose selector list holds `selector`. */
function declarationsOf({
  css,
  selector,
}: {
  css: string;
  selector: string;
}): string {
  const declarations: string[] = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = (match[1] ?? "").split(",").map((part) => part.trim());
    if (selectors.includes(selector)) {
      declarations.push(match[2] ?? "");
    }
  }

  return declarations.join("");
}

describe("the travelling box's styles", () => {
  it("travels for 650 ms, and for none under reduced motion", () => {
    const css = read("../../../../../packages/ui/src/Theme/styles/global.css");
    const [motion = "", reduced = ""] = css.split("prefers-reduced-motion");

    expect(motion).toContain("--ds-duration-travel: 650ms;");
    expect(reduced).toContain("--ds-duration-travel: 0ms;");
  });

  it("hides the front an entry's box travels away from, its surface too, leaving its room, and shows it again at once, with no fade", () => {
    const css = read("../CollectionViews/CollectionViews.module.css");

    const away = declarationsOf({
      css,
      selector: ".front[data-travel-origin] > *",
    });
    expect(away).toContain("opacity: 0;");
    expect(away).toContain("transition: none;");
    expect(
      declarationsOf({ css, selector: ".front[data-travel-landed] > *" })
    ).toContain("transition: none;");
    expect(
      declarationsOf({ css, selector: ".front[data-travel-origin]" })
    ).toMatch(/background: none;[\s\S]*box-shadow: none;/);
  });

  it("hides the open pane's flat front and 3D box from the first frame while a box travels to or from them, leaving their room", () => {
    const css = read("../GameBoxViewer/GameBoxViewer.module.css");
    const scope =
      ":global(html[data-box-travelling]) :global([data-game-pane])";

    for (const part of [".flat", ".still", ".spinner", ".canvas"]) {
      expect(declarationsOf({ css, selector: `${scope} ${part}` })).toMatch(
        /opacity: 0;[\s\S]*transition: none;/
      );
    }
  });

  it("keeps the open pane's 3D box hidden while any travelling copy is on the page, handing over to the flat front alone", () => {
    const css = read("../GameBoxViewer/GameBoxViewer.module.css");
    const scope =
      ":global(html[data-box-copy-shown]) :global([data-game-pane])";

    expect(declarationsOf({ css, selector: `${scope} .canvas` })).toMatch(
      /opacity: 0;[\s\S]*transition: none;/
    );
    expect(declarationsOf({ css, selector: `${scope} .flat` })).toBe("");
  });

  it("shows a drawn 3D box in one step whenever it takes over from the flat front, the flat front hidden under it at once, and the flat front again at once when the box hides", () => {
    const css = read("../GameBoxViewer/GameBoxViewer.module.css");

    expect(declarationsOf({ css, selector: ".canvas" })).toContain(
      "transition: none;"
    );
    expect(
      declarationsOf({ css, selector: ".square:has(.revealed) .flat" })
    ).toBe("\n  visibility: hidden;\n");
    expect(declarationsOf({ css, selector: ".flat" })).toContain(
      "transition: none;"
    );
  });
});
