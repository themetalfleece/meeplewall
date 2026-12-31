// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { CloseButton } from "./CloseButton.component";

describe("CloseButton", () => {
  it("is a button named by its label that submits nothing", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToStaticMarkup(
      <CloseButton label="Close the game" onClick={vi.fn()} />
    );
    const button = container.querySelector("button");

    expect(button?.getAttribute("aria-label")).toBe("Close the game");
    expect(button?.getAttribute("type")).toBe("button");
  });
});
