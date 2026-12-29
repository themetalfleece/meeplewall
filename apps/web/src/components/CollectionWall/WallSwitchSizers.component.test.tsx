// @vitest-environment jsdom

import { renderToString } from "react-dom/server";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { drawnTextsOf } from "@/test/drawn-texts";
import { WALL_SWITCH_LABELS } from "./CollectionWall.constants";
import styles from "./CollectionWall.module.css";
import { WallSwitchSizers } from "./WallSwitchSizers.component";

// jsdom's URL replaces Node's, so the path is joined rather than resolved from the module's URL.
const drawnTexts = drawnTextsOf({
  cssPath: join(import.meta.dirname, "CollectionWall.module.css"),
  styles,
});

function renderSizers(): HTMLElement[] {
  const rendered = document.createElement("div");
  rendered.innerHTML = renderToString(<WallSwitchSizers />);

  return [...rendered.querySelectorAll("span")];
}

describe("WallSwitchSizers", () => {
  it("lays out every label the view's switch can show, in order, drawn by the stylesheet", () => {
    const sizers = renderSizers();

    const drawn = sizers.map((sizer) =>
      [...sizer.classList]
        .map((className) => drawnTexts.get(className))
        .find((text) => text !== undefined)
    );
    expect(drawn).toEqual(WALL_SWITCH_LABELS);
    expect(WALL_SWITCH_LABELS).toHaveLength(3);
  });

  it("puts none of the labels in the page's text, nor any word at all, and hides each from assistive technology", () => {
    const sizers = renderSizers();

    expect(sizers).toHaveLength(WALL_SWITCH_LABELS.length);
    for (const sizer of sizers) {
      expect(sizer.textContent).toBe("");
      expect(sizer.className).toContain(styles.switchSizer);
      expect(sizer.getAttribute("aria-hidden")).toBe("true");
    }
  });
});
