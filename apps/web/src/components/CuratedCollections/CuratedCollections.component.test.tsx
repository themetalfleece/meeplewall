// @vitest-environment jsdom

import { act, type ReactNode } from "react";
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

vi.mock("next/link", () => ({
  default: ({
    href,
    className,
    children,
  }: {
    href: string;
    className: string;
    children: ReactNode;
  }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const { CuratedCollections } = await import("./CuratedCollections.component");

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

describe("CuratedCollections", () => {
  it("links to each listed collection, in the listed order", () => {
    act(() => {
      root.render(
        <CuratedCollections
          collections={[
            { username: "zed", blurb: "Listed first." },
            { username: "first last", blurb: "Listed second." },
          ]}
        />
      );
    });

    expect(container.querySelector("h2")?.textContent).toBe(
      "Collections to browse"
    );
    expect(
      [...container.querySelectorAll("li a")].map((link) => ({
        href: link.getAttribute("href"),
        text: [...link.children].map((part) => part.textContent),
      }))
    ).toEqual([
      { href: "/u/zed", text: ["zed", "Listed first."] },
      { href: "/u/first%20last", text: ["first last", "Listed second."] },
    ]);
  });

  it("renders no section and no heading when the list is empty", () => {
    act(() => {
      root.render(<CuratedCollections collections={[]} />);
    });

    expect(container.innerHTML).toBe("");
  });
});
