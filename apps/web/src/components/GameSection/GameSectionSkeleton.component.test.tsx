// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  FLAT_LINES,
  SWITCH_LABELS,
  TURN_BUTTONS,
} from "@/components/GameBoxViewer/GameBoxViewer.constants";
import viewerStyles from "@/components/GameBoxViewer/GameBoxViewer.module.css";
import { GameSectionSkeleton } from "./GameSectionSkeleton.component";

describe("GameSectionSkeleton", () => {
  it("is marked busy while it stands in, which an error page's retry waits out", () => {
    const rendered = document.createElement("div");
    rendered.innerHTML = renderToString(<GameSectionSkeleton />);

    expect(rendered.firstElementChild?.getAttribute("aria-busy")).toBe("true");
  });

  it("holds an unseen square for each of the viewer's turn buttons beside the switch's room, hidden from assistive technology", () => {
    const rendered = document.createElement("div");
    rendered.innerHTML = renderToString(<GameSectionSkeleton />);

    // The switch's room holds the viewer's unseen labels; the turn buttons' room comes after it.
    const switchRoom = rendered.querySelector(
      `.${viewerStyles.switchSizer}`
    )?.parentElement;
    expect(
      switchRoom?.querySelectorAll(`.${viewerStyles.switchSizer}`)
    ).toHaveLength(SWITCH_LABELS.length);
    const room = switchRoom?.nextElementSibling;
    expect(room?.children.length).toBe(TURN_BUTTONS.length);
    expect(TURN_BUTTONS.length).toBe(3);
    expect(room?.textContent).toBe("");
    expect(room?.closest('[aria-hidden="true"]')).toBe(
      rendered.firstElementChild
    );
  });

  it("holds the viewer's line room under the box square, with every line it can show laid out unseen", () => {
    const rendered = document.createElement("div");
    rendered.innerHTML = renderToString(<GameSectionSkeleton />);

    const lineRoom = rendered.querySelector(
      `.${viewerStyles.lineSizer}`
    )?.parentElement;
    const sizers = [...(lineRoom?.children ?? [])];
    expect(sizers).toHaveLength(FLAT_LINES.length);
    for (const sizer of sizers) {
      expect(sizer.className).toContain(viewerStyles.lineSizer);
    }
    // The square comes first in the stage, empty, and the line's room under it.
    const square = lineRoom?.previousElementSibling;
    expect(square?.childElementCount).toBe(0);
    expect(square?.hasAttribute("data-box-square")).toBe(true);
    expect(
      square?.parentElement?.nextElementSibling?.querySelectorAll(
        `.${viewerStyles.switchSizer}`
      )
    ).toHaveLength(SWITCH_LABELS.length);
  });

  it("holds the room of the note on an estimated size under the switch's row, as the viewer does for any size", () => {
    const rendered = document.createElement("div");
    rendered.innerHTML = renderToString(<GameSectionSkeleton />);

    const note = rendered.querySelector(`.${viewerStyles.noteSizer}`);
    const row = rendered.querySelector(`.${viewerStyles.switchSizer}`)
      ?.parentElement?.parentElement;
    expect(note?.parentElement).toBe(row?.nextElementSibling);
    expect(note?.textContent).toBe("");
  });

  it("puts none of the box's lines or switch labels in its HTML, as text or in an attribute, since a crawler would read them as the page's", () => {
    const rendered = document.createElement("div");
    rendered.innerHTML = renderToString(<GameSectionSkeleton />);

    expect(rendered.textContent).toBe("");
    const attributes = [...rendered.querySelectorAll("*")].flatMap((element) =>
      [...element.attributes].map((attribute) => attribute.value)
    );
    for (const words of [...FLAT_LINES, ...SWITCH_LABELS]) {
      for (const value of attributes) {
        expect(value).not.toContain(words);
      }
    }
  });

  it("marks its box square, which a box travelling from the collection aims at while the game streams", () => {
    const rendered = document.createElement("div");
    rendered.innerHTML = renderToString(<GameSectionSkeleton />);

    expect(rendered.querySelectorAll("[data-box-square]")).toHaveLength(1);
  });

  it("marks the placeholder that stands where the game's title will, which a collection's pane brings into view as it opens", () => {
    const rendered = document.createElement("div");
    rendered.innerHTML = renderToString(<GameSectionSkeleton />);

    const marked = rendered.querySelectorAll("[data-pane-title]");
    expect(marked).toHaveLength(1);
    expect(marked[0]?.parentElement?.firstElementChild).toBe(marked[0]);
    expect(marked[0]?.nextElementSibling?.childElementCount).toBeGreaterThan(0);
  });

  it("holds the title's own words unseen once it runs in the browser, and draws nothing below the credits", () => {
    window.history.replaceState(null, "", "/g/13-catan");
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() =>
      root.render(<GameSectionSkeleton pathname="/g/822-carcassonne" />)
    );

    const title = container.querySelector("[data-pane-title]");
    expect(title?.textContent).toBe("Carcassonne (0000)");
    expect(title?.querySelector("script")).toBeNull();
    // The title, the facts and the credits.
    expect(title?.parentElement?.childElementCount).toBe(3);

    act(() => root.render(<GameSectionSkeleton key="address" />));
    expect(container.querySelector("[data-pane-title]")?.textContent).toBe(
      "Catan (0000)"
    );
    act(() => root.unmount());
  });
});
