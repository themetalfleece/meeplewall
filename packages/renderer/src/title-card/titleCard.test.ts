import { describe, expect, it } from "vitest";
import { ROUND_CARD_TEXT_WIDTH } from "../model/packageLayout.js";
import {
  isTitleCard,
  layoutTitleCard,
  MAX_NAME_LINES,
  type MeasureText,
  NARROW_MAX_NAME_LINES,
  titleCardColors,
} from "./titleCard.js";

/** Every character half as wide as the font is tall, narrower than the card's estimate. */
const measure: MeasureText = ({ text, fontSize }) =>
  Array.from(text).length * fontSize * 0.5;

const CARD = { width: 800, height: 1000 };
/** The width text may take: the card less 12% of its shorter side either side. */
const MAX_WIDTH = 800 - 2 * 800 * 0.12;

describe("isTitleCard", () => {
  it("tells a card from a cover URL", () => {
    expect(isTitleCard("/cover.webp")).toBe(false);
    expect(
      isTitleCard({
        name: "Catan",
        year: 1995,
        background: "#c4473d",
        ink: "#fff",
      })
    ).toBe(true);
  });
});

describe("titleCardColors", () => {
  it("puts the card colour on the sides and a darker shade on the back and bottom", () => {
    expect(
      titleCardColors({
        name: "Catan",
        year: 1995,
        background: "#c4473d",
        ink: "#ffffff",
      })
    ).toEqual({
      sideColor: "#c4473d",
      edgeColor: "#762b25",
      isTitleCard: true,
    });
  });
});

describe("layoutTitleCard", () => {
  it("sets a short name on one line at the largest size, with the year below", () => {
    const layout = layoutTitleCard({
      name: "Catan",
      year: 1995,
      ...CARD,
      measure,
    });
    expect(layout.nameSize).toBeCloseTo(120);
    expect(layout.nameLines.map((line) => line.text)).toEqual(["Catan"]);
    expect(layout.year?.text).toBe("1995");
    expect(layout.year?.centerY).toBeGreaterThan(
      layout.nameLines[0]?.centerY ?? 0
    );
  });

  it("centres the block of name and year on the card", () => {
    const layout = layoutTitleCard({
      name: "Catan",
      year: 1995,
      ...CARD,
      measure,
    });
    const top =
      (layout.nameLines[0]?.centerY ?? 0) - (layout.nameSize * 1.2) / 2;
    const bottom = (layout.year?.centerY ?? 0) + (layout.yearSize * 1.2) / 2;
    expect(top).toBeCloseTo(CARD.height - bottom);
  });

  it("leaves the year line out when there is no year, and centres the name alone", () => {
    const layout = layoutTitleCard({
      name: "Catan",
      year: null,
      ...CARD,
      measure,
    });
    expect(layout.year).toBeNull();
    expect(layout.nameLines[0]?.centerY).toBeCloseTo(CARD.height / 2);
  });

  it("wraps a long name to as many as three lines before it shrinks", () => {
    const layout = layoutTitleCard({
      name: "Azul Azul Azul",
      year: 2017,
      ...CARD,
      measure: ({ text, fontSize }) => text.length * fontSize * 0.75,
    });
    expect(layout.nameSize).toBeCloseTo(120);
    expect(layout.nameLines.map((line) => line.text)).toEqual([
      "Azul",
      "Azul",
      "Azul",
    ]);
  });

  // What `cardNameSize` and `cardNameCap` in the web app give the flat card, in percent.
  it.each([
    { name: "Catan", percent: 15 },
    { name: "The Castles of Burgundy", percent: 10.13 },
    { name: "The Castles of Burgundy: Special Edition", percent: 8 },
    { name: "Photosynthesis", percent: 7.24 },
  ])("sets $name at the size the flat card does", ({ name, percent }) => {
    const layout = layoutTitleCard({ name, year: null, ...CARD, measure });
    expect((layout.nameSize / CARD.width) * 100).toBeCloseTo(percent, 1);
  });

  it("puts the year the flat card's 4% of the shorter side under the name", () => {
    const layout = layoutTitleCard({
      name: "Catan",
      year: 1995,
      ...CARD,
      measure,
    });
    const nameBottom =
      (layout.nameLines[0]?.centerY ?? 0) + (layout.nameSize * 1.2) / 2;
    const yearTop = (layout.year?.centerY ?? 0) - (layout.yearSize * 1.2) / 2;
    expect(yearTop - nameBottom).toBeCloseTo(CARD.width * 0.04);
  });

  it("shrinks a name that needs more than three lines at full size", () => {
    const name = "Twilight Imperium Fourth Edition Prophecy";
    const layout = layoutTitleCard({ name, year: 2017, ...CARD, measure });
    expect(layout.nameSize).toBeLessThan(120);
    expect(layout.nameLines.length).toBeLessThanOrEqual(MAX_NAME_LINES);
    expect(layout.nameLines.map((line) => line.text).join(" ")).toBe(name);
    for (const line of layout.nameLines) {
      expect(
        measure({ text: line.text, fontSize: layout.nameSize })
      ).toBeLessThanOrEqual(MAX_WIDTH);
    }
  });

  it("ends a name too long even at the smallest size in an ellipsis on the third line", () => {
    const name = Array.from({ length: 30 }, (_, index) => `word${index}`).join(
      " "
    );
    const layout = layoutTitleCard({ name, year: 2020, ...CARD, measure });
    expect(layout.nameSize).toBeCloseTo(64);
    expect(layout.nameLines).toHaveLength(MAX_NAME_LINES);
    expect(layout.nameLines[2]?.text.endsWith("…")).toBe(true);
    expect(layout.nameLines[0]?.text.endsWith("…")).toBe(false);
    for (const line of layout.nameLines) {
      expect(
        measure({ text: line.text, fontSize: layout.nameSize })
      ).toBeLessThanOrEqual(MAX_WIDTH);
    }
  });

  it("shrinks a single word too wide for a line at the smallest size rather than cut it", () => {
    const name = "Pneumonoultramicroscopicsilicovolcanoconiosis";
    const layout = layoutTitleCard({ name, year: null, ...CARD, measure });
    expect(layout.nameLines.map((line) => line.text)).toEqual([name]);
    expect(
      measure({
        text: layout.nameLines[0]?.text ?? "",
        fontSize: layout.nameSize,
      })
    ).toBeLessThanOrEqual(MAX_WIDTH);
  });

  it.each([
    { kind: "decomposed accents", grapheme: "e\u0301\u0308\u0323" },
    { kind: "an emoji joined by ZWJ", grapheme: "👨\u200d👩\u200d👧" },
  ])(
    "cuts a name too long for its lines between whole graphemes, keeping $kind whole",
    ({ grapheme }) => {
      // The test's measure counts code points, so a cut inside a grapheme would fit sooner.
      const word = grapheme.repeat(3);
      const name = Array.from({ length: 30 }, () => word).join(" ");
      const layout = layoutTitleCard({ name, year: null, ...CARD, measure });
      expect(layout.nameLines).toHaveLength(MAX_NAME_LINES);
      const text = (layout.nameLines[2]?.text ?? "").replaceAll(" ", "");
      expect(text.endsWith("…")).toBe(true);
      const kept = text.slice(0, -1);
      expect(kept.length).toBeGreaterThan(0);
      expect(kept).toBe(grapheme.repeat(kept.length / grapheme.length));
    }
  );

  it("collapses the name's spacing and sets no lines for an empty name", () => {
    expect(
      layoutTitleCard({
        name: "  Go  ",
        year: null,
        ...CARD,
        measure,
      }).nameLines.map((line) => line.text)
    ).toEqual(["Go"]);
    expect(
      layoutTitleCard({ name: "", year: 2000, ...CARD, measure }).nameLines
    ).toEqual([]);
  });

  it("keeps the text to a centred band of the card, laid out as if the band were the card", () => {
    // A tube's whole wrap, 90 mm across and 150 mm tall, with a third of it for text.
    const wrap = { width: 1024, height: 543 };
    const band = { width: 1024 / 3, height: 543 };
    const name = "The Castles of Burgundy";

    const banded = layoutTitleCard({
      name,
      year: 2011,
      ...wrap,
      textWidth: 1 / 3,
      measure,
    });
    expect(banded).toEqual(
      layoutTitleCard({ name, year: 2011, ...band, measure })
    );
    const bandMaxWidth = band.width - 2 * band.width * 0.12;
    expect(banded.nameLines.length).toBeGreaterThan(1);
    for (const line of banded.nameLines) {
      expect(
        measure({ text: line.text, fontSize: banded.nameSize })
      ).toBeLessThanOrEqual(bandMaxWidth);
    }

    // Across the whole wrap the same name sets in longer lines, wider than the band.
    const unbanded = layoutTitleCard({ name, year: 2011, ...wrap, measure });
    expect(unbanded.nameSize).toBeGreaterThan(banded.nameSize);
    expect(
      measure({
        text: unbanded.nameLines[0]?.text ?? "",
        fontSize: unbanded.nameSize,
      })
    ).toBeGreaterThan(band.width);
  });

  it("still ends a name too long for the band in an ellipsis on the third line", () => {
    const name = Array.from({ length: 30 }, (_, index) => `word${index}`).join(
      " "
    );
    const layout = layoutTitleCard({
      name,
      year: 2020,
      width: 1024,
      height: 543,
      textWidth: 1 / 3,
      measure,
    });
    const bandWidth = 1024 / 3;
    expect(layout.nameSize).toBeCloseTo(bandWidth * 0.08);
    expect(layout.nameLines).toHaveLength(MAX_NAME_LINES);
    expect(layout.nameLines[2]?.text.endsWith("…")).toBe(true);
    for (const line of layout.nameLines) {
      expect(
        measure({ text: line.text, fontSize: layout.nameSize })
      ).toBeLessThanOrEqual(bandWidth - 2 * bandWidth * 0.12);
    }
  });

  it("keeps a long name on a round lid's card inside the lid's circle", () => {
    const lid = { width: 1024, height: 1024 };
    for (const name of [
      "The Castles of Burgundy",
      "Abcdefghij Abcdefghij Abcdefghij",
      Array.from({ length: 30 }, (_, index) => `word${index}`).join(" "),
    ]) {
      const layout = layoutTitleCard({
        name,
        year: 2011,
        ...lid,
        textWidth: ROUND_CARD_TEXT_WIDTH,
        measure,
      });
      expect(layout.nameLines.length).toBeLessThanOrEqual(MAX_NAME_LINES);
      for (const line of layout.nameLines) {
        const halfWidth =
          measure({ text: line.text, fontSize: layout.nameSize }) / 2;
        const farEdge =
          Math.abs(line.centerY - lid.height / 2) + layout.nameSize / 2;
        expect(Math.hypot(halfWidth, farEdge)).toBeLessThanOrEqual(
          lid.width / 2
        );
      }
    }
  });

  describe("on a narrow front", () => {
    // A tube 75 mm across and 265 mm tall: its wrap is about 910 by 1024
    // pixels, and the third that faces the camera is less than a third as wide
    // as it is tall.
    const tube = { width: 910, height: 1024, textWidth: 1 / 3 };
    const bandWidth = 910 / 3;
    const bandMaxWidth = bandWidth - 2 * bandWidth * 0.12;
    /** Half the face's height, which the text is sized from. */
    const reference = 1024 / 2;

    it("sizes the name and year from half the face's height, not its width", () => {
      const layout = layoutTitleCard({
        name: "Azul",
        year: 2017,
        ...tube,
        measure,
      });
      expect(layout.nameSize).toBeCloseTo(reference * 0.15);
      expect(layout.yearSize).toBeCloseTo(reference * 0.075);
      expect(layout.nameLines.map((line) => line.text)).toEqual(["Azul"]);
      expect(
        measure({ text: "Azul", fontSize: layout.nameSize })
      ).toBeLessThanOrEqual(bandMaxWidth);
      expect(
        measure({ text: "2017", fontSize: layout.yearSize })
      ).toBeLessThanOrEqual(bandMaxWidth);
    });

    it("wraps a name to as many as five lines before it shrinks", () => {
      const layout = layoutTitleCard({
        name: "Aaaa Bbbb Cccc Dddd Eeee",
        year: 2017,
        ...tube,
        measure,
      });
      expect(layout.nameSize).toBeCloseTo(reference * 0.15);
      expect(layout.nameLines).toHaveLength(NARROW_MAX_NAME_LINES);
      const yearBottom =
        (layout.year?.centerY ?? 0) + (layout.yearSize * 1.2) / 2;
      expect(yearBottom).toBeLessThan(tube.height);
    });

    it("shrinks below its smallest size only for a word wider than the band, so the word stays whole, and keeps the year no larger", () => {
      const layout = layoutTitleCard({
        name: "Photosynthesis",
        year: 2017,
        ...tube,
        measure,
      });
      expect(layout.nameLines.map((line) => line.text)).toEqual([
        "Photosynthesis",
      ]);
      expect(layout.nameSize).toBeLessThan(reference * 0.08);
      expect(
        measure({ text: "Photosynthesis", fontSize: layout.nameSize })
      ).toBeLessThanOrEqual(bandMaxWidth + 1e-9);
      expect(layout.yearSize).toBeLessThanOrEqual(layout.nameSize);
    });

    it("shrinks the year to fit a band too narrow for it at its size", () => {
      // A sliver of a band: a tenth of the face's height wide.
      const sliver = { width: 300, height: 1024, textWidth: 1 / 3 };
      const sliverMaxWidth = 100 - 2 * 100 * 0.12;
      const layout = layoutTitleCard({
        name: "Go",
        year: 2017,
        ...sliver,
        measure,
      });
      expect(
        measure({ text: "2017", fontSize: layout.yearSize })
      ).toBeLessThanOrEqual(sliverMaxWidth + 1e-9);
      expect(
        measure({ text: "Go", fontSize: layout.nameSize })
      ).toBeLessThanOrEqual(sliverMaxWidth);
    });

    it("ends a name too long at its smallest size in an ellipsis on the fifth line, at that size", () => {
      const name = Array.from({ length: 30 }, (_, index) => `w${index}`).join(
        " "
      );
      const layout = layoutTitleCard({ name, year: 2020, ...tube, measure });
      expect(layout.nameSize).toBeCloseTo(reference * 0.08);
      expect(layout.nameLines).toHaveLength(NARROW_MAX_NAME_LINES);
      expect(layout.nameLines[4]?.text.endsWith("…")).toBe(true);
      for (const line of layout.nameLines) {
        expect(
          measure({ text: line.text, fontSize: layout.nameSize })
        ).toBeLessThanOrEqual(bandMaxWidth);
      }
    });
  });

  it("sizes the text by the shorter side on a landscape card", () => {
    const layout = layoutTitleCard({
      name: "Go",
      year: null,
      width: 1000,
      height: 500,
      measure,
    });
    expect(layout.nameSize).toBeCloseTo(75);
  });
});

/** The card's smallest name size: 8% of its shorter side. */
const SMALLEST_NAME_SIZE = 800 * 0.08;

/** Every character as wide as the font is tall, as Chinese and Japanese are set. */
const measureSquare: MeasureText = ({ text, fontSize }) =>
  Array.from(text).length * fontSize;

function nameLines(name: string): { size: number; lines: string[] } {
  const layout = layoutTitleCard({
    name,
    year: null,
    ...CARD,
    measure: measureSquare,
  });
  return {
    size: layout.nameSize,
    lines: layout.nameLines.map((line) => line.text),
  };
}

describe("layoutTitleCard with a name written without spaces", () => {
  const chinese = "璀璨宝石宝可梦版本特别收藏版本特别收藏宝石宝";

  it("wraps a Chinese name between its characters over three lines, rather than cutting it", () => {
    const { size, lines } = nameLines(chinese);
    expect(size).toBeGreaterThan(SMALLEST_NAME_SIZE);
    expect(lines).toHaveLength(3);
    expect(lines.join("")).toBe(chinese);
    for (const text of lines) {
      expect(measureSquare({ text, fontSize: size })).toBeLessThanOrEqual(
        MAX_WIDTH
      );
    }
  });

  it("breaks a Japanese name between its words, adds no spaces, and keeps punctuation off the start of a line", () => {
    const name = "カタンの開拓者たち：海洋版とその拡張セット";
    const { size, lines } = nameLines(name);
    expect(size).toBeGreaterThan(SMALLEST_NAME_SIZE);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe(name);
    for (const text of lines) expect(text.startsWith("：")).toBe(false);
  });

  it("never starts a line with a long-vowel mark when it breaks inside a word", () => {
    // One katakana word whose eighth character, where the first line is full, is the mark.
    const name = "アイウエオカキークケコサシスセソタチツテト";
    const { size, lines } = nameLines(name);
    expect(size).toBeGreaterThan(SMALLEST_NAME_SIZE);
    expect(lines.join("")).toBe(name);
    for (const text of lines) expect(text.startsWith("ー")).toBe(false);
  });

  it("keeps small kana and long-vowel marks with the character before them when a word is wider than a line", () => {
    // Characters four times as wide as the test's usual, so one word is wider than a line.
    const wide: MeasureText = ({ text, fontSize }) =>
      Array.from(text).length * fontSize * 2;
    const name = "コンピューター";
    const lines = layoutTitleCard({
      name,
      year: null,
      ...CARD,
      measure: wide,
    }).nameLines.map((line) => line.text);
    expect(lines).toEqual(["コン", "ピュー", "ター"]);
  });

  it("keeps the space between a spaced word and the run after it", () => {
    const name = `Go ${chinese.slice(0, 12)}`;
    const { size, lines } = nameLines(name);
    expect(size).toBeGreaterThan(SMALLEST_NAME_SIZE);
    expect(lines[0]?.startsWith("Go ")).toBe(true);
    expect(lines.join("")).toBe(name);
  });

  it("still wraps between characters where the browser has no Intl.Segmenter", () => {
    const segmenter = Intl.Segmenter;
    Reflect.deleteProperty(Intl, "Segmenter");
    try {
      const { size, lines } = nameLines(chinese);
      expect(size).toBeGreaterThan(SMALLEST_NAME_SIZE);
      expect(lines.join("")).toBe(chinese);
    } finally {
      Reflect.defineProperty(Intl, "Segmenter", {
        value: segmenter,
        writable: true,
        configurable: true,
      });
    }
  });
});
