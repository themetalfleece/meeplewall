// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Select } from "./Select.component";
import type { SelectOption } from "./Select.types";

function ignoreChange() {
  // The markup is all these tests read.
}

function renderSelect(options: SelectOption[]) {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(
    <Select
      id="sort"
      label="Sort by"
      options={options}
      value="year"
      onChange={ignoreChange}
    />
  );
  const select = container.querySelector("select");
  if (select === null) {
    throw new Error("The select is not rendered");
  }
  return { container, select };
}

describe("Select", () => {
  it("is a native list labelled by its visible label, on its value", () => {
    const { container, select } = renderSelect([
      { value: "name", label: "Name" },
      { value: "year", label: "Year" },
    ]);

    expect(
      container.querySelector(`label[for="${select.id}"]`)?.textContent
    ).toBe("Sort by");
    expect(select.value).toBe("year");
  });
});
