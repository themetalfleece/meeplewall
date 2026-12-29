// @vitest-environment jsdom

import { act, type ChangeEvent } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { ChoiceGroup } from "./ChoiceGroup.component";

const CHOICES = [
  { value: "", label: "Any" },
  { value: "1", label: "1" },
  { value: "10", label: "10+" },
];

let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
});

function radios(): HTMLInputElement[] {
  return [
    ...container.querySelectorAll<HTMLInputElement>('input[type="radio"]'),
  ];
}

describe("ChoiceGroup", () => {
  it("names a group of radios by its label, each by its own, with the value's one checked", () => {
    act(() =>
      root.render(
        <ChoiceGroup
          id="players"
          label="Players"
          choices={CHOICES}
          value="10"
          onChange={vi.fn()}
          isSet
        />
      )
    );

    expect(container.querySelector("fieldset > legend")?.textContent).toBe(
      "Players"
    );
    expect(radios().map((radio) => radio.labels?.[0]?.textContent)).toEqual([
      "Any",
      "1",
      "10+",
    ]);
    expect(radios().map((radio) => radio.checked)).toEqual([
      false,
      false,
      true,
    ]);
    expect(container.querySelector("#players")?.hasAttribute("data-set")).toBe(
      true
    );
  });

  it("reports the pressed choice's value", () => {
    const picked: string[] = [];
    const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
      picked.push(event.target.value);
    };
    act(() =>
      root.render(
        <ChoiceGroup
          id="players"
          label="Players"
          choices={CHOICES}
          value=""
          onChange={handleChange}
        />
      )
    );

    act(() => radios()[1]?.click());

    expect(picked).toEqual(["1"]);
  });

  it("keeps two groups' picks apart", () => {
    act(() =>
      root.render(
        ["first", "second"].map((id) => (
          <ChoiceGroup
            key={id}
            id={id}
            label={id}
            choices={CHOICES}
            value="1"
            onChange={vi.fn()}
          />
        ))
      )
    );

    expect(radios().filter((radio) => radio.checked)).toHaveLength(2);
  });
});
