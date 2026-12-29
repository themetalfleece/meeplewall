// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Checkbox } from "./Checkbox.component";

function ignoreChange() {
  // The markup is all these tests read.
}

function renderCheckbox() {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(
    <Checkbox
      id="shelf-owned"
      name="shelf"
      value="owned"
      label="Owned"
      checked
      onChange={ignoreChange}
      aria-describedby="shelves-hint"
    />
  );
  const box = container.querySelector<HTMLInputElement>(
    'input[type="checkbox"]'
  );
  if (box === null) {
    throw new Error("The checkbox is not rendered");
  }

  return { container, box };
}

describe("Checkbox", () => {
  it("is a native checkbox labelled by its visible label, with its form name and value", () => {
    const { container, box } = renderCheckbox();

    expect(container.querySelector(`label[for="${box.id}"]`)?.textContent).toBe(
      "Owned"
    );
    expect(box.checked).toBe(true);
    expect(box.name).toBe("shelf");
    expect(box.value).toBe("owned");
    expect(box.getAttribute("aria-describedby")).toBe("shelves-hint");
  });
});
