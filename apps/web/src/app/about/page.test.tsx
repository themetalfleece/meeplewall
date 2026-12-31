// @vitest-environment jsdom

import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));

const { default: AboutPage, metadata } = await import("./page");

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

function readPage<Result>(read: (container: HTMLElement) => Result): Result {
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => root.render(<AboutPage />));
  const result = read(container);
  act(() => root.unmount());

  return result;
}

function pageText(): string {
  return readPage((container) =>
    container.textContent.replaceAll("\u00a0", "").replaceAll(/\s+/g, " ")
  );
}

function linkHref(name: string): string | null {
  return readPage((container) => {
    const link = Array.from(container.querySelectorAll("a")).find(
      (anchor) => anchor.textContent.trim() === name
    );

    return link === undefined ? null : link.getAttribute("href");
  });
}

describe("the /about page", () => {
  it("asks search engines not to index it", () => {
    expect(metadata.robots).toEqual({ index: false });
  });

  it("says Meeplewall is not affiliated with, sponsored by or endorsed by BoardGameGeek", () => {
    expect(pageText()).toContain(
      "It is not affiliated with, sponsored by or endorsed by BoardGameGeek, LLC."
    );
  });

  it("links the XML API Terms of Use the data is used under", () => {
    expect(pageText()).toContain(
      "read only through its official XML API with a registered application token, and are used under its XML API Terms of Use"
    );
    expect(linkHref("XML API Terms of Use")).toBe(
      "https://boardgamegeek.com/wiki/page/XML_API_Terms_of_Use"
    );
  });

  it("links the source code at github.com/themetalfleece/meeplewall, under the MIT license", () => {
    expect(pageText()).toContain(
      "The source code is on GitHub under the MIT license"
    );
    expect(linkHref("GitHub")).toBe(
      "https://github.com/themetalfleece/meeplewall"
    );
  });
});
