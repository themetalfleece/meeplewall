// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/link", () => ({
  default: ({ href, children }: { href: string; children: string }) => (
    <a href={href}>{children}</a>
  ),
}));

vi.mock("next/navigation", () => ({
  useParams: () => ({ uId: "alice%20b" }),
}));

const { CollectionSectionSkeleton } = await import(
  "./CollectionSectionSkeleton.component"
);
const { default: browserStyles } = await import(
  "@/components/CollectionBrowser/CollectionBrowser.module.css"
);
const { default: syncStyles } = await import(
  "@/components/SyncWatcher/SyncWatcher.module.css"
);
const { default: styles } = await import("./CollectionSection.module.css");

function renderSkeleton(): HTMLElement {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(<CollectionSectionSkeleton />);

  return container;
}

function byClass(root: HTMLElement, className: string | undefined) {
  if (className === undefined) {
    throw new Error("No such class in the module");
  }

  return root.querySelector(`.${CSS.escape(className)}`);
}

/**
 * The text of the section's skeleton, before the browser's own skeleton below it and without the
 * line only a visit without JavaScript shows.
 */
function sectionText(skeleton: HTMLElement): string {
  skeleton.querySelector("noscript")?.remove();
  const layout = byClass(skeleton, browserStyles.layout);
  layout?.remove();

  return skeleton.textContent ?? "";
}

describe("CollectionSectionSkeleton", () => {
  it("links nowhere, since the shell does not know whose collection it stands for", () => {
    const skeleton = renderSkeleton();

    expect(skeleton.textContent).toContain("Clear filters");
    expect(skeleton.querySelectorAll("a")).toHaveLength(0);
  });

  it("is marked busy while it stands in, which an error page's retry waits out", () => {
    const skeleton = renderSkeleton();
    const header = byClass(skeleton, browserStyles.header);

    expect(header?.closest('[aria-busy="true"]')).not.toBeNull();
  });

  it("says without JavaScript that the collection needs it, hiding every part of the skeleton there", () => {
    const skeleton = renderSkeleton();

    const line = skeleton.querySelector("noscript");
    expect(line?.innerHTML).toContain(
      "Showing this collection needs JavaScript."
    );
    const hidden = [styles.skeleton, browserStyles.skeleton];
    for (const part of skeleton.children) {
      if (part !== line) {
        expect(hidden.some((name) => part.classList.contains(name ?? ""))).toBe(
          true
        );
      }
    }
    for (const path of [
      "CollectionSection.module.css",
      "../CollectionBrowser/CollectionBrowser.module.css",
    ]) {
      const css = readFileSync(join(import.meta.dirname, path), "utf8");
      expect(css).toMatch(
        /@media \(scripting: none\) \{\s*\.skeleton \{\s*display: none;/
      );
    }
  });

  it("holds the header's title, in its real words but not as a heading, and its count line in the browser's own classes", () => {
    const skeleton = renderSkeleton();
    const header = byClass(skeleton, browserStyles.header);
    const title = byClass(skeleton, browserStyles.title);

    expect(header?.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(title?.tagName).toBe("P");
    expect(title?.textContent).toBe("alice b’s collection");
    expect(byClass(skeleton, browserStyles.count)).not.toBeNull();
    expect(skeleton.querySelector("h1, h2, h3, h4, h5, h6")).toBeNull();
  });

  it("holds the sync bar's room, its line and its button, before the browser's skeleton", () => {
    const skeleton = renderSkeleton();
    const bar = byClass(skeleton, syncStyles.bar);
    const layout = byClass(skeleton, browserStyles.layout);

    expect(bar?.closest("[inert]")).not.toBeNull();
    expect(byClass(skeleton, syncStyles.message)).not.toBeNull();
    expect(bar?.querySelector("button")).not.toBeNull();
    expect(
      bar !== null &&
        layout !== null &&
        bar.compareDocumentPosition(layout) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
  });

  it("carries no made-up figure or line in its HTML, only the title's real words and its buttons'", () => {
    expect(sectionText(renderSkeleton())).toBe(
      "alice b’s collectionCopy linkCopiedView on BoardGameGeek"
    );
  });

  it("draws every filler its lines use from the stylesheet", () => {
    // jsdom's URL replaces Node's, so the path is joined rather than resolved from the module's URL.
    const css = readFileSync(
      join(import.meta.dirname, "CollectionSection.module.css"),
      "utf8"
    );

    for (const filler of [
      "titleFiller",
      "countFiller",
      "syncFiller",
      "buttonFiller",
    ]) {
      expect(styles[filler]).toBeDefined();
      expect(css).toMatch(
        new RegExp(`\\.${filler}::before \\{\\n  content: "`)
      );
    }
  });
});
