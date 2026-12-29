import { shadeHexColor } from "../material/color.js";
import type { PackageColors } from "../model/PackageModel.js";
import type { BoxCovers, TitleCard } from "../types.js";

/** The font a title card is drawn in when the caller names none. */
export const DEFAULT_TITLE_CARD_FONT = "Comfortaa, sans-serif";
/** The card's weight: the display face's bold, as the brand sets its titles. */
export const TITLE_CARD_FONT_WEIGHT = 700;
/** A card-fronted box's back and bottom, against its sides. */
const EDGE_SHADE = 0.6;
/** The most lines a name wraps to before it shrinks. */
export const MAX_NAME_LINES = 3;
/** The most lines a name wraps to before it shrinks on a narrow front. */
export const NARROW_MAX_NAME_LINES = 5;
/**
 * The least share of the face's height the text is sized from. A front
 * narrower than this share of its height (a tube shows a third of its wrap) is
 * sized as if it were this wide, so its text is not sized by its width alone.
 */
export const NARROW_FRONT_SHARE = 0.5;
/** The space around the text, as a fraction of the card's shorter side. */
const PADDING = 0.12;
/** The name's largest and smallest size, as fractions of the card's shorter side. */
const LARGEST_NAME = 0.15;
const SMALLEST_NAME = 0.08;
/** How many halvings the search for the name's size takes: far under a pixel. */
const SIZE_SEARCH_STEPS = 20;
/** A little over the average width of a bold Comfortaa character, in ems, as the flat card counts it. */
const CHARACTER_WIDTH = 0.75;
/** A Chinese or Japanese character's width, in ems. */
const UNSPACED_CHARACTER_WIDTH = 1;
/** The year's size, as a fraction of the card's shorter side. */
const YEAR_SIZE = 0.075;
/** The gap between the name and the year, as a fraction of the card's shorter side. */
const YEAR_GAP = 0.04;
const LINE_HEIGHT = 1.2;
const ELLIPSIS = "…";

/** Whether a front is a title card rather than a cover URL. */
export function isTitleCard(front: BoxCovers["front"]): front is TitleCard {
  return typeof front !== "string";
}

/** A card-fronted box's colours: the card's colour on its sides, a darker shade on its back and bottom. */
export function titleCardColors(card: TitleCard): PackageColors {
  return {
    sideColor: card.background,
    edgeColor: shadeHexColor({ hex: card.background, factor: EDGE_SHADE }),
    isTitleCard: true,
  };
}

/** The width of `text` drawn at `fontSize` pixels in the card's font. */
export type MeasureText = (input: { text: string; fontSize: number }) => number;

/** One line of text, centred on the card at `centerY`. */
export interface CardLine {
  text: string;
  centerY: number;
}

/** Where a title card's text goes, in canvas pixels. */
export interface TitleCardLayout {
  nameSize: number;
  nameLines: CardLine[];
  yearSize: number;
  /** Null when the game has no year. */
  year: CardLine | null;
}

/**
 * Lays out a card's name and year, centred as one block. The text keeps to a
 * band `textWidth` of the card wide, centred, and is padded by the band's
 * shorter side. It is sized from that shorter side, or from half the band's
 * height when the band is narrower than that (`NARROW_FRONT_SHARE`), so a
 * narrow front's text scales with the face rather than with its width alone.
 *
 * The name wraps at word breaks to at most three lines, or five on a narrow
 * front (`namePieces` says where a line may break); when it still does not fit
 * it shrinks, down to its smallest size, as the web's flat card does
 * (`fitName`). At that size whatever does not fit ends in an ellipsis on the last
 * line. Only a single word wider than the band shrinks the name further, so a
 * word is never cut.
 * The year is sized from the same side, never larger than the name and never
 * wider than the band.
 */
export function layoutTitleCard({
  name,
  year,
  width,
  height,
  textWidth = 1,
  measure,
}: {
  name: string;
  year: number | null;
  width: number;
  height: number;
  /** The share of the card's width the text may use, from 0 to 1. */
  textWidth?: number;
  measure: MeasureText;
}): TitleCardLayout {
  const bandWidth = width * textWidth;
  const shorter = Math.min(bandWidth, height);
  const reference = Math.max(shorter, height * NARROW_FRONT_SHARE);
  const narrow = reference > shorter;
  const maxWidth = bandWidth - 2 * shorter * PADDING;
  const { size, lines } = fitName({
    pieces: namePieces(name),
    maxWidth,
    largest: reference * LARGEST_NAME,
    smallest: reference * SMALLEST_NAME,
    maxLines: narrow ? NARROW_MAX_NAME_LINES : MAX_NAME_LINES,
    measure,
  });
  const yearTarget = Math.min(reference * YEAR_SIZE, size);
  const yearSize =
    year === null
      ? yearTarget
      : fitYear({ text: String(year), size: yearTarget, maxWidth, measure });

  const nameLineHeight = size * LINE_HEIGHT;
  const yearGap = year === null ? 0 : reference * YEAR_GAP;
  const yearLineHeight = year === null ? 0 : yearSize * LINE_HEIGHT;
  const blockHeight = lines.length * nameLineHeight + yearGap + yearLineHeight;
  const top = (height - blockHeight) / 2;

  return {
    nameSize: size,
    nameLines: lines.map((text, index) => ({
      text,
      centerY: top + (index + 0.5) * nameLineHeight,
    })),
    yearSize,
    year:
      year === null
        ? null
        : {
            text: String(year),
            centerY:
              top +
              lines.length * nameLineHeight +
              yearGap +
              yearLineHeight / 2,
          },
  };
}

/** The year's size: `size`, or smaller when the year would not fit `maxWidth` at it. */
function fitYear({
  text,
  size,
  maxWidth,
  measure,
}: {
  text: string;
  size: number;
  maxWidth: number;
  measure: MeasureText;
}): number {
  const yearWidth = measure({ text, fontSize: size });
  if (yearWidth <= maxWidth) return size;

  return (size * maxWidth) / yearWidth;
}

/**
 * The name's size and its lines at that size. The size is worked out as the flat
 * card's is, from an estimate of each character's width, so the two cards set a
 * name alike: the largest between `smallest` and `largest` at which it is
 * estimated to fit, or `smallest` when it does not fit there, less only for a
 * word too wide for a line. The lines are then broken by the font's real widths,
 * as a browser breaks the flat card's.
 */
function fitName({
  pieces,
  maxWidth,
  largest,
  smallest,
  maxLines,
  measure,
}: {
  pieces: NamePiece[];
  maxWidth: number;
  largest: number;
  smallest: number;
  maxLines: number;
  measure: MeasureText;
}): { size: number; lines: string[] } {
  const sizeBy = ({
    from,
    measureBy,
  }: {
    from: number;
    measureBy: MeasureText;
  }): number =>
    sizeForWidestWord({
      pieces,
      size: largestFitting({
        smallest: Math.min(smallest, from),
        largest: from,
        fits: (fontSize) =>
          fitsLines({
            lines: wrapPieces({
              pieces,
              fontSize,
              maxWidth,
              measure: measureBy,
            }).map(joinPieces),
            fontSize,
            maxWidth,
            maxLines,
            measure: measureBy,
          }),
      }),
      maxWidth,
      measure: measureBy,
    });
  // A name of wide letters can still be wider than the estimate gave it.
  const size = sizeBy({
    from: sizeBy({ from: largest, measureBy: estimateWidth }),
    measureBy: measure,
  });
  const wrapped = wrapPieces({ pieces, fontSize: size, maxWidth, measure });
  if (wrapped.length <= maxLines) {
    return { size, lines: wrapped.map(joinPieces) };
  }

  const lines = wrapped.slice(0, maxLines - 1).map(joinPieces);
  const rest = joinPieces(wrapped.slice(maxLines - 1).flat());
  lines.push(truncate({ text: rest, fontSize: size, maxWidth, measure }));
  return { size, lines };
}

/**
 * The largest size between `smallest` and `largest` that `fits`, or `smallest`
 * when none does. What fits at a size fits at every smaller one, so the range is
 * halved down to it.
 */
function largestFitting({
  smallest,
  largest,
  fits,
}: {
  smallest: number;
  largest: number;
  fits: (size: number) => boolean;
}): number {
  if (fits(largest)) return largest;
  if (!fits(smallest)) return smallest;

  let fitting = smallest;
  let tooLarge = largest;
  for (let step = 0; step < SIZE_SEARCH_STEPS; step += 1) {
    const middle = (fitting + tooLarge) / 2;
    if (fits(middle)) fitting = middle;
    else tooLarge = middle;
  }
  return fitting;
}

/** A text's width from its character count alone, as the flat card estimates it. */
const estimateWidth: MeasureText = ({ text, fontSize }) => {
  let width = 0;
  for (const character of text) {
    width += UNSPACED_SCRIPT.test(character)
      ? UNSPACED_CHARACTER_WIDTH
      : CHARACTER_WIDTH;
  }
  return width * fontSize;
};

function fitsLines({
  lines,
  fontSize,
  maxWidth,
  maxLines,
  measure,
}: {
  lines: string[];
  fontSize: number;
  maxWidth: number;
  maxLines: number;
  measure: MeasureText;
}): boolean {
  return (
    lines.length <= maxLines &&
    lines.every((text) => measure({ text, fontSize }) <= maxWidth)
  );
}

/**
 * `size`, or the size at which the widest word just fits `maxWidth` when it is
 * wider than that at `size`. A piece that may break between its characters
 * counts only its widest unbreakable part.
 */
function sizeForWidestWord({
  pieces,
  size,
  maxWidth,
  measure,
}: {
  pieces: NamePiece[];
  size: number;
  maxWidth: number;
  measure: MeasureText;
}): number {
  const unbreakable = pieces.flatMap((piece) =>
    piece.breaksInside ? characterPieces(piece) : [piece]
  );
  const widest = Math.max(
    0,
    ...unbreakable.map((piece) => measure({ text: piece.text, fontSize: size }))
  );
  if (widest <= maxWidth) return size;

  return (size * maxWidth) / widest;
}

/**
 * A part of a name a line may break before, with what joins it to the piece
 * before it on the same line: a space between words, nothing inside a run of
 * Chinese or Japanese.
 */
interface NamePiece {
  text: string;
  joiner: "" | " ";
  /** Whether a line may also break between its characters when it is wider than a line. */
  breaksInside: boolean;
}

/** Han, hiragana and katakana: scripts written without spaces, where a line may break between words. */
const UNSPACED_SCRIPT =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
/** Characters a line never starts with: closing marks, small kana and iteration marks. */
const NO_LINE_START =
  /^[\p{Pe}\p{Pf}\p{Po}ー々ゝゞヽヾぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ]/u;
/** Opening marks a line never ends with. */
const NO_LINE_END = /[\p{Ps}\p{Pi}]$/u;
const WORD_LIKE = /[\p{L}\p{N}]/u;

/** One segment of a run of text, and whether it is a word rather than punctuation. */
interface Segment {
  text: string;
  wordLike: boolean;
}

let wordSegmenter: Intl.Segmenter | undefined;
let graphemeSegmenter: Intl.Segmenter | undefined;

/** The segmenter for `granularity`, or null where the browser has none (Firefox before 125). */
function segmenterFor(granularity: "word" | "grapheme"): Intl.Segmenter | null {
  if (typeof Intl.Segmenter !== "function") return null;
  if (granularity === "word") {
    wordSegmenter ??= new Intl.Segmenter(undefined, { granularity });
    return wordSegmenter;
  }
  graphemeSegmenter ??= new Intl.Segmenter(undefined, { granularity });
  return graphemeSegmenter;
}

/** A run's words and the punctuation between them; code points where there is no word segmenter. */
function wordSegments(text: string): Segment[] {
  const segmenter = segmenterFor("word");
  if (!segmenter) {
    return Array.from(text, (character) => ({
      text: character,
      wordLike: WORD_LIKE.test(character),
    }));
  }
  return Array.from(segmenter.segment(text), (segment) => ({
    text: segment.segment,
    wordLike: segment.isWordLike === true,
  }));
}

/** A run's characters as a reader sees them; code points where there is no grapheme segmenter. */
function graphemes(text: string): string[] {
  const segmenter = segmenterFor("grapheme");
  if (!segmenter) return Array.from(text);

  return Array.from(segmenter.segment(text), (segment) => segment.segment);
}

/**
 * Splits a name into the pieces a line may break before. Words between spaces
 * are pieces of their own. A run in a script written without spaces also
 * breaks between the words a word segmenter finds in it, never next to
 * punctuation or before a mark a line never starts with, and may break between
 * its characters when one of its words is wider than a line.
 */
function namePieces(name: string): NamePiece[] {
  const pieces: NamePiece[] = [];
  for (const run of name.trim().split(/\s+/).filter(Boolean)) {
    if (!UNSPACED_SCRIPT.test(run)) {
      pieces.push({ text: run, joiner: " ", breaksInside: false });
      continue;
    }

    let previous: Segment | null = null;
    let current: NamePiece = { text: "", joiner: " ", breaksInside: false };
    for (const segment of wordSegments(run)) {
      const breaks =
        previous?.wordLike === true &&
        segment.wordLike &&
        !NO_LINE_START.test(segment.text) &&
        (UNSPACED_SCRIPT.test(previous.text) ||
          UNSPACED_SCRIPT.test(segment.text));
      if (breaks) {
        pieces.push(current);
        current = { text: "", joiner: "", breaksInside: false };
      }
      current.text += segment.text;
      current.breaksInside ||= UNSPACED_SCRIPT.test(segment.text);
      previous = segment;
    }
    pieces.push(current);
  }
  return pieces;
}

/**
 * A piece as the characters a line may break between: a closing mark or small
 * kana stays with the character before it, an opening mark with the one after.
 */
function characterPieces(piece: NamePiece): NamePiece[] {
  const parts: string[] = [];
  for (const character of graphemes(piece.text)) {
    const last = parts.at(-1);
    if (
      last !== undefined &&
      (NO_LINE_START.test(character) || NO_LINE_END.test(last))
    ) {
      parts[parts.length - 1] = last + character;
    } else {
      parts.push(character);
    }
  }
  return parts.map((text, index) => ({
    text,
    joiner: index === 0 ? piece.joiner : "",
    breaksInside: false,
  }));
}

/** A line's text: its pieces, each after its joiner but the first. */
function joinPieces(pieces: NamePiece[]): string {
  return pieces
    .map((piece, index) =>
      index === 0 ? piece.text : piece.joiner + piece.text
    )
    .join("");
}

/**
 * Greedy wrap of pieces into lines. A piece wider than a line that may break
 * inside is wrapped by its characters; any other gets a line to itself.
 */
function wrapPieces({
  pieces,
  fontSize,
  maxWidth,
  measure,
}: {
  pieces: NamePiece[];
  fontSize: number;
  maxWidth: number;
  measure: MeasureText;
}): NamePiece[][] {
  const units = pieces.flatMap((piece) =>
    piece.breaksInside && measure({ text: piece.text, fontSize }) > maxWidth
      ? characterPieces(piece)
      : [piece]
  );
  const lines: NamePiece[][] = [];
  let current: NamePiece[] = [];
  for (const unit of units) {
    const candidate = [...current, unit];
    if (
      current.length > 0 &&
      measure({ text: joinPieces(candidate), fontSize }) > maxWidth
    ) {
      lines.push(current);
      current = [unit];
    } else {
      current = candidate;
    }
  }
  if (current.length > 0) lines.push(current);

  return lines;
}

/**
 * Shortens a line that does not fit until it and an ellipsis do. The last line
 * holds every word the lines before it left over, so when there were any it
 * never fits and always ends in the ellipsis.
 */
function truncate({
  text,
  fontSize,
  maxWidth,
  measure,
}: {
  text: string;
  fontSize: number;
  maxWidth: number;
  measure: MeasureText;
}): string {
  if (measure({ text, fontSize }) <= maxWidth) return text;

  // By grapheme, so a cut never leaves an accent or half an emoji before the ellipsis.
  const characters = graphemes(text);
  while (characters.length > 0) {
    const candidate = `${characters.join("").trimEnd()}${ELLIPSIS}`;
    if (measure({ text: candidate, fontSize }) <= maxWidth) return candidate;
    characters.pop();
  }
  return ELLIPSIS;
}
