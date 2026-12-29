// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from "vitest";
import {
  expectedGameTitle,
  gameLinkAttributes,
  gameNameOf,
  SLUG_TITLE_SCRIPT,
} from "./game-link";

const PATH = "/g/926-catan-cities-knights";

beforeEach(() => {
  document.body.replaceChildren();
  window.history.replaceState(null, "", "/");
});

function addLink({
  href,
  name,
  year,
}: {
  href: string;
  name: string;
  year: number | null;
}): HTMLAnchorElement {
  const link = document.createElement("a");
  link.href = href;
  for (const [attribute, value] of Object.entries(
    gameLinkAttributes({ name, year })
  )) {
    if (value !== undefined) {
      link.setAttribute(attribute, String(value));
    }
  }
  document.body.append(link);

  return link;
}

describe("gameNameOf", () => {
  it("reads the name a link carries, and none from one that has none", () => {
    expect(gameNameOf(addLink({ href: PATH, name: "CATAN", year: 1995 }))).toBe(
      "CATAN"
    );
    expect(gameNameOf(document.createElement("a"))).toBeNull();
  });
});

describe("expectedGameTitle", () => {
  it("takes a link's name and year where the document links to the game", () => {
    addLink({ href: "/g/13-catan", name: "CATAN", year: 1995 });
    addLink({
      href: `${PATH}?sort=year`,
      name: "Catan: Cities & Knights",
      year: 1998,
    });

    expect(expectedGameTitle(PATH)).toBe("Catan: Cities & Knights (1998)");
  });

  it("leaves the year out for a game with none", () => {
    addLink({ href: PATH, name: "Cities", year: null });

    expect(expectedGameTitle(PATH)).toBe("Cities");
  });

  it("spells the title from the address with no link to it, holding a year's room", () => {
    expect(expectedGameTitle(PATH)).toBe("Catan Cities Knights (0000)");
    expect(expectedGameTitle("/u/ann/g/13-catan")).toBe("Catan (0000)");
  });

  it("tells nothing for an address with no name", () => {
    expect(expectedGameTitle("/g/13")).toBeNull();
    expect(expectedGameTitle("/u/ann")).toBeNull();
  });
});

describe("SLUG_TITLE_SCRIPT", () => {
  /** Runs the script where the skeleton has it, right after the title's element. */
  function runAt(pathname: string): string {
    window.history.replaceState(null, "", pathname);
    const title = document.createElement("span");
    const script = document.createElement("script");
    script.textContent = SLUG_TITLE_SCRIPT;
    document.body.append(title);
    Object.defineProperty(document, "currentScript", {
      configurable: true,
      value: script,
    });
    title.after(script);
    new Function(SLUG_TITLE_SCRIPT)();

    return title.textContent;
  }

  it.each([PATH, "/u/ann/g/13-catan"])(
    "fills in the title the address %s tells",
    (pathname) => {
      expect(runAt(pathname)).toBe(expectedGameTitle(pathname));
    }
  );

  it("leaves the element empty for an address with no name", () => {
    expect(runAt("/g/13")).toBe("");
  });
});
