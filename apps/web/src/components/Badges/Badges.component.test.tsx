// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { Badges } from "./Badges.component";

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

describe("Badges", () => {
  it("lists each badge in order", () => {
    act(() => {
      root.render(
        <Badges
          badges={[
            { kind: "owned", label: "Owned" },
            { kind: "rating", label: "Rated 9" },
          ]}
          size="small"
        />
      );
    });

    expect(
      [...container.querySelectorAll("li")].map((item) => item.textContent)
    ).toEqual(["Owned", "Rated 9"]);
  });

  it("marks each badge with its kind, which picks a shelf's colour", () => {
    act(() => {
      root.render(
        <Badges
          badges={[
            { kind: "wantToPlay", label: "Want to play" },
            { kind: "rating", label: "Rated 9" },
          ]}
        />
      );
    });

    expect(
      [...container.querySelectorAll("li")].map((item) =>
        item.getAttribute("data-kind")
      )
    ).toEqual(["wantToPlay", "rating"]);
  });

  it("renders nothing when there are no badges", () => {
    act(() => {
      root.render(<Badges badges={[]} />);
    });

    expect(container.querySelector("ul")).toBeNull();
  });
});
