// @vitest-environment jsdom

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Surface } from "./Surface.component";

describe("Surface", () => {
  it("renders a div unless told to be a section or an article", () => {
    expect(renderToStaticMarkup(<Surface>Card</Surface>)).toMatch(
      /^<div [^>]*>Card<\/div>$/
    );
    expect(renderToStaticMarkup(<Surface as="article">Card</Surface>)).toMatch(
      /^<article [^>]*>Card<\/article>$/
    );
  });

  it("is named by the heading it is given", () => {
    const markup = renderToStaticMarkup(
      <Surface as="section" aria-labelledby="card-heading">
        Card
      </Surface>
    );

    expect(markup).toMatch(/^<section [^>]*aria-labelledby="card-heading"/);
  });

  it("keeps the caller's class beside its own", () => {
    const markup = renderToStaticMarkup(
      <Surface className="status">Card</Surface>
    );

    expect(markup).toMatch(/class="[^"]*\bstatus\b/);
  });
});
