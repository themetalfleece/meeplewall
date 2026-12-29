// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CreditNames } from "./CreditNames.component";

const PUBLISHERS = ["KOSMOS", "Catan Studio", "999 Games"];

let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
});

function render({
  names,
  visibleCount,
}: {
  names: string[];
  visibleCount: number;
}) {
  act(() => {
    root.render(<CreditNames names={names} visibleCount={visibleCount} />);
  });
}

/** The text a sighted visitor reads: hidden names left out. */
function visibleText(): string {
  const clone = container.cloneNode(true);
  if (!(clone instanceof HTMLElement)) {
    throw new Error("The container did not clone as an element");
  }
  for (const hidden of clone.querySelectorAll("[hidden]")) {
    hidden.remove();
  }

  return clone.textContent ?? "";
}

function moreButton(): HTMLButtonElement {
  const button = container.querySelector("button");
  if (button === null) {
    throw new Error("No button rendered");
  }
  return button;
}

describe("CreditNames", () => {
  it("shows the first names and collapses the rest behind 'and N more'", () => {
    render({ names: PUBLISHERS, visibleCount: 1 });

    expect(visibleText()).toBe("KOSMOS and 2 more");
    expect(moreButton().getAttribute("aria-expanded")).toBe("false");
  });

  it("expands every name when 'and N more' is pressed, and collapses them again", () => {
    render({ names: PUBLISHERS, visibleCount: 1 });

    act(() => {
      moreButton().click();
    });

    expect(visibleText()).toBe("KOSMOS, Catan Studio, 999 Games Show fewer");
    expect(moreButton().getAttribute("aria-expanded")).toBe("true");
    expect(
      document.getElementById(moreButton().getAttribute("aria-controls") ?? "")
    ).not.toBeNull();

    act(() => {
      moreButton().click();
    });

    expect(visibleText()).toBe("KOSMOS and 2 more");
  });

  it("shows every name with no button when none are past the limit", () => {
    render({
      names: ["Klaus Teuber", "Benjamin Teuber", "Guido Teuber"],
      visibleCount: 3,
    });

    expect(visibleText()).toBe("Klaus Teuber, Benjamin Teuber, Guido Teuber");
    expect(container.querySelector("button")).toBeNull();
  });

  it("keeps the collapsed names in the page for crawlers", () => {
    render({ names: PUBLISHERS, visibleCount: 1 });

    expect(container.textContent).toContain("Catan Studio, 999 Games");
  });
});
