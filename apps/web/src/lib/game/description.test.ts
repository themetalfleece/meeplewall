import { describe, expect, it } from "vitest";
import { descriptionBlocks } from "./description";

describe("descriptionBlocks", () => {
  it("starts a paragraph at each blank line and keeps a single line break inside one", () => {
    expect(
      descriptionBlocks("First line\nSecond line\n\nNext paragraph")
    ).toEqual([
      { kind: "paragraph", lines: ["First line", "Second line"] },
      { kind: "paragraph", lines: ["Next paragraph"] },
    ]);
  });

  it("reads Windows and old Mac line endings as line breaks", () => {
    expect(descriptionBlocks("One\r\nTwo\r\n\r\nThree\rFour")).toEqual([
      { kind: "paragraph", lines: ["One", "Two"] },
      { kind: "paragraph", lines: ["Three", "Four"] },
    ]);
  });

  it("drops spaces around each line, and a line of spaces counts as blank", () => {
    expect(descriptionBlocks("  One  \n   \nTwo\t")).toEqual([
      { kind: "paragraph", lines: ["One"] },
      { kind: "paragraph", lines: ["Two"] },
    ]);
  });

  it("is empty for a description of blank lines alone", () => {
    expect(descriptionBlocks("")).toEqual([]);
    expect(descriptionBlocks(" \n\n \r\n\t")).toEqual([]);
  });

  it("makes a run of bullet lines a list, apart from the line that introduces it", () => {
    expect(
      descriptionBlocks("Contents:\n• 1 board\n- 4 pawns\n* 60 cards\nEnjoy!")
    ).toEqual([
      { kind: "paragraph", lines: ["Contents:"] },
      { kind: "bullets", items: ["1 board", "4 pawns", "60 cards"] },
      { kind: "paragraph", lines: ["Enjoy!"] },
    ]);
  });

  it("makes a single bullet line a list of one", () => {
    expect(descriptionBlocks("Includes:\n\n• A promo card")).toEqual([
      { kind: "paragraph", lines: ["Includes:"] },
      { kind: "bullets", items: ["A promo card"] },
    ]);
  });

  it("reads a bullet touching its text, but not a dash or star touching a word", () => {
    expect(descriptionBlocks("•Tiles\n-5 points\n*Note")).toEqual([
      { kind: "bullets", items: ["Tiles"] },
      { kind: "paragraph", lines: ["-5 points", "*Note"] },
    ]);
  });

  it("makes a run of numbered lines a numbered list, keeping the numbers written", () => {
    expect(descriptionBlocks("2. Draw\n3. Play\n5. Score")).toEqual([
      {
        kind: "numbered",
        items: [
          { number: 2, text: "Draw" },
          { number: 3, text: "Play" },
          { number: 5, text: "Score" },
        ],
      },
    ]);
  });

  it("keeps a sentence that starts with a number and no full stop, or with a year, as text", () => {
    expect(
      descriptionBlocks("2 players race to the end.\n1995. A good year.")
    ).toEqual([
      {
        kind: "paragraph",
        lines: ["2 players race to the end.", "1995. A good year."],
      },
    ]);
  });

  it("splits bullets and numbers into a list each where the markers change kind", () => {
    expect(descriptionBlocks("• Wood\n1. Build\n2. Trade\n- Ore")).toEqual([
      { kind: "bullets", items: ["Wood"] },
      {
        kind: "numbered",
        items: [
          { number: 1, text: "Build" },
          { number: 2, text: "Trade" },
        ],
      },
      { kind: "bullets", items: ["Ore"] },
    ]);
  });

  it("keeps markup-looking text as text", () => {
    expect(
      descriptionBlocks('<script>alert("x")</script>\n• <b>bold</b>')
    ).toEqual([
      { kind: "paragraph", lines: ['<script>alert("x")</script>'] },
      { kind: "bullets", items: ["<b>bold</b>"] },
    ]);
  });
});
