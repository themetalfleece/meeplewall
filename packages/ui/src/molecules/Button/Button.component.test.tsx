// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "./Button.component";

function render(markup: string): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = markup;
  const element = container.firstElementChild;
  if (!(element instanceof HTMLElement)) {
    throw new Error("Nothing was rendered");
  }

  return element;
}

describe("Button", () => {
  it("renders a button that does not submit unless asked", () => {
    const button = render(renderToStaticMarkup(<Button>Show</Button>));

    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
  });

  it("submits its name and value when it is a submit button", () => {
    const button = render(
      renderToStaticMarkup(
        <Button type="submit" name="dir" value="desc" aria-pressed={false}>
          Descending
        </Button>
      )
    );

    expect(button.getAttribute("type")).toBe("submit");
    expect(button.getAttribute("name")).toBe("dir");
    expect(button.getAttribute("value")).toBe("desc");
    expect(button.getAttribute("aria-pressed")).toBe("false");
  });

  it("renders a link drawn as a button when it has an address", () => {
    const link = render(
      renderToStaticMarkup(
        <Button href="/u/alice" appearance="secondary">
          Clear filters
        </Button>
      )
    );

    expect(link.tagName).toBe("A");
    expect(link.getAttribute("href")).toBe("/u/alice");
    expect(link.getAttribute("data-appearance")).toBe("secondary");
    expect(link.hasAttribute("type")).toBe(false);
  });

  it("opens a link to another site in a new tab, and says so", () => {
    const link = render(
      renderToStaticMarkup(
        <Button href="https://example.com" isExternal>
          Example
        </Button>
      )
    );

    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener noreferrer");
    expect(
      link.querySelector('svg[role="img"]')?.getAttribute("aria-label")
    ).toBe("(opens in a new tab)");
  });

  it("marks the link to the state already shown as current", () => {
    const link = render(
      renderToStaticMarkup(
        <Button href="/u/alice" appearance="secondary" aria-current="true">
          Column
        </Button>
      )
    );

    expect(link.getAttribute("aria-current")).toBe("true");
  });

  it("names a button whose text alone does not say what it does", () => {
    const button = render(
      renderToStaticMarkup(
        <Button aria-label="2 expansions of CATAN" aria-expanded={false}>
          2
        </Button>
      )
    );

    expect(button.getAttribute("aria-label")).toBe("2 expansions of CATAN");
  });
});
