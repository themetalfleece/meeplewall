import type { CollectionShelf } from "@meeplewall/db/shelves";
import type {
  GameBoxInput,
  PackageShape,
  TitleCard,
} from "@meeplewall/renderer/types";
import { z } from "zod";
import {
  type BoxFront,
  type GameBoxView,
  PLACEHOLDER_COVER_PATH,
  toGameBoxInput,
} from "@/lib/game/game-view";
import {
  CANCEL_3D_GLYPH_PATH,
  CANCEL_3D_LABEL,
  CONTEXT_LOST_LINE,
  CORAL_CARD_TOKENS,
  COVER_FAILED_LINE,
  DRAW_FAILED_LINE,
  LINE_PART_MAX_LENGTH,
  LOAD_FAILED_LINE,
  LOADING_3D_LINE,
  NO_WEBGL_LINE,
  PANE_STAGE_SVH,
  READY_3D_LINE,
  SHELF_CARD_TOKENS,
  SHOW_FLAT_GLYPH_PATH,
  SHOW_FLAT_LABEL,
  SLOW_DEVICE_LINE,
  TRY_3D_GLYPH_PATH,
  TRY_3D_LABEL,
  WIDE_STAGE_PX,
} from "./GameBoxViewer.constants";
import type {
  BoxFailure,
  BoxViewSnapshot,
  BoxViewState,
  CardTokens,
  DeviceCheck,
  DeviceHints,
  DisplayedFront,
  FlatImageSource,
  GameBoxLoad,
  LoadLine,
  SceneStyle,
  StoredBoxView,
  WebglProbe,
} from "./GameBoxViewer.types";

/** `UNMASKED_RENDERER_WEBGL` from `WEBGL_debug_renderer_info`. */
const UNMASKED_RENDERER_WEBGL = 0x9246;
/** Renderer names of GPUs drawn in software, on the CPU. */
const SOFTWARE_RENDERER =
  /SwiftShader|llvmpipe|Software|Microsoft Basic Render/i;
/** The smallest texture limit the box's covers fit in. */
const MIN_MAX_TEXTURE_SIZE = 2048;
const LOW_MEMORY_GB = 1;
const LOW_CORE_COUNT = 4;

const storedBoxViewSchema = z.object({
  mode: z.enum(["3d", "2d"]),
  by: z.enum(["visitor", "check"]),
});

/** Reads a stored choice, or null for anything missing or malformed. */
export function parseStoredBoxView(raw: string | null): StoredBoxView | null {
  if (raw === null) {
    return null;
  }

  try {
    const parsed = storedBoxViewSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** The title card's tokens: `shelf`'s, or coral for none. */
export function cardTokensFor(shelf: CollectionShelf | null): CardTokens {
  if (shelf === null) {
    return CORAL_CARD_TOKENS;
  }

  return SHELF_CARD_TOKENS[shelf];
}

/**
 * What the front shows now. A pouch shows its cutout, as the 3D pouch does. A cover the image
 * processor has not stored yet shows the placeholder, then the title card once the page has
 * stopped waiting for it.
 */
export function displayedFront({
  front,
  shape,
  waitEnded,
}: {
  front: BoxFront;
  shape: PackageShape;
  waitEnded: boolean;
}): DisplayedFront {
  if (shape.kind === "pouch") {
    return { kind: "cutout", url: shape.cutout };
  }
  if (front.kind === "cover") {
    return { kind: "cover", url: front.url, srcSet: front.srcSet };
  }
  if (front.kind === "pending" && !waitEnded) {
    return { kind: "placeholder" };
  }

  return { kind: "card" };
}

/** The memory and core counts the browser reports; `deviceMemory` is Chromium's alone. */
export function deviceHintsOf(
  navigator: Pick<Navigator, "hardwareConcurrency">
): DeviceHints {
  const deviceMemory: unknown = Reflect.get(navigator, "deviceMemory");

  return {
    deviceMemory: typeof deviceMemory === "number" ? deviceMemory : null,
    hardwareConcurrency: navigator.hardwareConcurrency,
  };
}

function rendererName(context: WebglProbe): string {
  const debugInfo = context.getExtension("WEBGL_debug_renderer_info");
  const name =
    debugInfo === null
      ? context.getParameter(context.RENDERER)
      : context.getParameter(UNMASKED_RENDERER_WEBGL);

  return typeof name === "string" ? name : "";
}

/** The texture limit, or null where the context does not answer with a number. */
function maxTextureSize(context: WebglProbe): number | null {
  const size = context.getParameter(context.MAX_TEXTURE_SIZE);

  return typeof size === "number" ? size : null;
}

function isLowMemory(hints: DeviceHints): boolean {
  if (hints.deviceMemory === null) {
    return false;
  }

  return (
    hints.deviceMemory <= LOW_MEMORY_GB &&
    hints.hardwareConcurrency <= LOW_CORE_COUNT
  );
}

/** Frees a throwaway context at once, so it does not count against the browser's limit. */
function loseContext(context: WebglProbe): void {
  const extension = context.getExtension("WEBGL_lose_context");
  if (
    typeof extension === "object" &&
    extension !== null &&
    "loseContext" in extension &&
    typeof extension.loseContext === "function"
  ) {
    extension.loseContext();
  }
}

/**
 * Judges the device from a throwaway WebGL context: none means no WebGL. It is weak when the GPU
 * is drawn in software, textures are capped under 2048 px, or it has at most 1 GB of memory with
 * at most 4 cores, where the browser reports memory at all. A context that comes back already
 * lost, as after a GPU process reset, or that gives no texture limit, answers nothing, so the
 * check gives no verdict: null. The context is freed afterwards.
 */
export function inspectDevice({
  context,
  hints,
}: {
  context: WebglProbe | null;
  hints: DeviceHints;
}): DeviceCheck | null {
  if (context === null) {
    return { webgl: false };
  }

  try {
    if (context.isContextLost()) {
      return null;
    }
    const textureLimit = maxTextureSize(context);
    if (textureLimit === null) {
      return null;
    }

    const weak =
      SOFTWARE_RENDERER.test(rendererName(context)) ||
      textureLimit < MIN_MAX_TEXTURE_SIZE ||
      isLowMemory(hints);
    return { webgl: true, weak };
  } finally {
    loseContext(context);
  }
}

/**
 * A WebGL 2 context on a canvas that is never shown, else null. WebGL 1 counts as no WebGL,
 * since three dropped it and the renderer could never start on it.
 */
export function createThrowawayContext(): WebglProbe | null {
  try {
    return document.createElement("canvas").getContext("webgl2");
  } catch {
    return null;
  }
}

function storedChoiceView(choice: StoredBoxView): BoxViewState | null {
  if (choice.by === "visitor") {
    return choice.mode === "3d"
      ? { kind: "3d", probe: false }
      : { kind: "2d", reason: "visitor" };
  }
  if (choice.mode === "2d") {
    return { kind: "2d", reason: "slow" };
  }

  return null;
}

/**
 * Which view the box shows. Missing WebGL always means the flat cover, and so do a renderer that
 * could not start WebGL and a context lost this visit, until the visitor asks for 3D again. A
 * visitor's choice comes next, then a stored check verdict, then the device check; 3D chosen by
 * no one is measured as it draws.
 */
export function resolveBoxView(snapshot: BoxViewSnapshot): BoxViewState {
  const { device, choice } = snapshot;
  if (device === null) {
    return { kind: "checking" };
  }
  if (!device.webgl) {
    return { kind: "2d", reason: "no-webgl" };
  }
  if (snapshot.webglFailed) {
    return { kind: "2d", reason: "webgl-failed" };
  }
  if (snapshot.contextLost) {
    return { kind: "2d", reason: "context-lost" };
  }
  const chosen = choice === null ? null : storedChoiceView(choice);
  if (chosen !== null) {
    return chosen;
  }
  if (device.weak) {
    return { kind: "2d", reason: "slow" };
  }

  return { kind: "3d", probe: true };
}

/**
 * The view once this box's own trouble is counted: 3D that could not load its code or front, paint
 * its title card or lay the box out shows the flat cover instead, with the switch offering 3D
 * again.
 */
export function viewWithFailure({
  state,
  failure,
  load,
}: {
  state: BoxViewState;
  failure: BoxFailure | null;
  load: GameBoxLoad;
}): BoxViewState {
  if (state.kind !== "3d") {
    return state;
  }
  if (load.kind === "failed") {
    return { kind: "2d", reason: "load-failed" };
  }
  if (failure !== null) {
    return { kind: "2d", reason: failure };
  }

  return state;
}

/** The line under the box saying why it is flat, or null when nothing needs saying. */
export function flatLine(state: BoxViewState): string | null {
  if (state.kind !== "2d") {
    return null;
  }
  if (state.reason === "slow") {
    return SLOW_DEVICE_LINE;
  }
  if (state.reason === "no-webgl") {
    return NO_WEBGL_LINE;
  }
  if (state.reason === "webgl-failed" || state.reason === "context-lost") {
    return CONTEXT_LOST_LINE;
  }
  if (state.reason === "load-failed") {
    return LOAD_FAILED_LINE;
  }
  if (state.reason === "cover-failed") {
    return COVER_FAILED_LINE;
  }
  if (state.reason === "card-failed" || state.reason === "draw-failed") {
    return DRAW_FAILED_LINE;
  }

  return null;
}

/**
 * The line under the box: "Loading 3D…" while 3D is loading, then that it is ready once it has
 * shown, else why the box is flat, or null. When each of those shows is up to `loadLine`.
 */
export function boxLine({
  state,
  loadLine,
}: {
  state: BoxViewState;
  /** What the line says about 3D on its way. */
  loadLine: LoadLine;
}): string | null {
  if (state.kind === "3d" && loadLine === "loading") {
    return LOADING_3D_LINE;
  }
  if (state.kind === "3d" && loadLine === "ready") {
    return READY_3D_LINE;
  }

  return flatLine(state);
}

/**
 * The switch's label, which says what pressing it does, or null while it is hidden: before the
 * check, and where there is no WebGL to switch to. 3D that has not shown yet still has the flat
 * cover on screen, so the switch offers to cancel it rather than to show the flat cover.
 */
export function switchLabel({
  state,
  revealed,
}: {
  state: BoxViewState;
  /** Whether the 3D box has shown over the flat cover. */
  revealed: boolean;
}): string | null {
  if (state.kind === "checking") {
    return null;
  }
  if (state.kind === "3d") {
    return revealed ? SHOW_FLAT_LABEL : CANCEL_3D_LABEL;
  }
  if (state.reason === "no-webgl") {
    return null;
  }

  return TRY_3D_LABEL;
}

/** The glyph the switch draws for `label` where its row is icons. */
export function switchGlyphPath(label: string): string {
  if (label === SHOW_FLAT_LABEL) {
    return SHOW_FLAT_GLYPH_PATH;
  }
  if (label === CANCEL_3D_LABEL) {
    return CANCEL_3D_GLYPH_PATH;
  }

  return TRY_3D_GLYPH_PATH;
}

/**
 * A line's rows: the whole line, or for one over `LINE_PART_MAX_LENGTH` two parts of about the
 * same length, split at the space nearest its middle.
 */
export function lineParts(line: string): string[] {
  if (line.length <= LINE_PART_MAX_LENGTH) {
    return [line];
  }
  const middle = line.length / 2;
  let split = -1;
  for (let at = line.indexOf(" "); at !== -1; at = line.indexOf(" ", at + 1)) {
    if (split === -1 || Math.abs(at - middle) < Math.abs(split - middle)) {
      split = at;
    }
  }
  if (split === -1) {
    return [line];
  }

  return [line.slice(0, split), line.slice(split + 1)];
}

/** The flat card's largest and smallest name sizes, in percent of its shorter side, as the 3D card's. */
const CARD_NAME_LARGEST = 15;
const CARD_NAME_SMALLEST = 8;
/** The width the card's padding leaves for text, in percent of its shorter side. */
const CARD_TEXT_WIDTH = 76;
/** A little over the average width of a bold Comfortaa character, in ems. */
const DISPLAY_CHARACTER_WIDTH = 0.75;
/** A Chinese or Japanese character's width, in ems. */
const UNSPACED_CHARACTER_WIDTH = 1;
/** The most lines the flat card's name wraps to, as the 3D card's (`MAX_NAME_LINES`). */
const CARD_NAME_LINES = 3;
/** The year's size, in percent of the card's shorter side, as the 3D card's. */
const CARD_YEAR_SIZE = 7.5;
/** How many halvings the search for the largest name size takes, enough for a hundredth. */
const NAME_SEARCH_STEPS = 20;
/** Han, hiragana and katakana: written without spaces, so a line may break between their characters. */
const UNSPACED_CHARACTER =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u;
/** One unspaced character, or a run of anything else, within a word. */
const WORD_PIECE =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]|[^\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]+/gu;

/** A part of a name a line may break before, with its width and the width joining it to the part before, in ems. */
interface NamePiece {
  width: number;
  joiner: number;
}

/**
 * The flat card's name size, in percent of its shorter side, as the 3D card's: its largest, shrunk
 * so the longest word fits on a line and the name wraps to three lines, but never under its
 * smallest, where a name still too long for three lines is cut. A Chinese or Japanese run counts
 * each character, since a line may break between them. CSS cannot measure a word, so this
 * estimates from the character count. Only a word too long for the card at that smallest size
 * takes the name under it, through `cardNameCap`.
 */
export function cardNameSize(name: string): number {
  const pieces = namePieces(name);
  const largest = Math.min(CARD_NAME_LARGEST, wordFitOf(pieces));
  if (largest <= CARD_NAME_SMALLEST) {
    return CARD_NAME_SMALLEST;
  }
  if (nameLines({ pieces, size: largest }) <= CARD_NAME_LINES) {
    return largest;
  }
  if (nameLines({ pieces, size: CARD_NAME_SMALLEST }) > CARD_NAME_LINES) {
    return CARD_NAME_SMALLEST;
  }

  const fitting = largestKeepingLines({
    pieces,
    fits: CARD_NAME_SMALLEST,
    wraps: largest,
  });
  return Math.max(CARD_NAME_SMALLEST, hundredthsBelow(fitting));
}

/**
 * The most the flat card's name grows to, in percent of its shorter side, however large the
 * reader's text size makes its floor: as large as lets its longest word fit a line whole, a
 * Chinese or Japanese run counting each character, and the name wrap to three lines, but never
 * under its own size (`cardNameSize`) unless the longest word needs less. A word too long for the
 * card at the 3D card's smallest size shrinks further, rather than break. Estimated from the
 * character count, as `cardNameSize` is.
 */
export function cardNameCap(name: string): number {
  const pieces = namePieces(name);
  const wordFit = wordFitOf(pieces);
  const least = Math.min(cardNameSize(name), wordFit);
  if (nameLines({ pieces, size: wordFit }) <= CARD_NAME_LINES) {
    return Math.max(least, hundredthsBelow(wordFit));
  }
  if (nameLines({ pieces, size: least }) > CARD_NAME_LINES) {
    return least;
  }

  const fitting = largestKeepingLines({ pieces, fits: least, wraps: wordFit });
  return Math.max(least, hundredthsBelow(fitting));
}

/** The most the flat card's year grows to, in percent of its shorter side: as large as fits a line. */
export function cardYearCap(year: number): number {
  return hundredthsBelow(
    CARD_TEXT_WIDTH / (String(year).length * DISPLAY_CHARACTER_WIDTH)
  );
}

/**
 * The flat card's name and year font sizes, as CSS values: each its size in container units
 * (the card's shorter side), raised to the reader's body or small text size where that is larger,
 * but never past its cap, so a word is never broken or cut, and the year never larger than the
 * name, as on the 3D card. Null for the year of a game with no year. `front` holds the same sizes
 * in container units alone, never raised, so the text scales with the front as a picture of it
 * would, as the 3D card's does.
 */
export function cardFontSizes({
  name,
  year,
}: {
  name: string;
  year: number | null;
}): {
  name: string;
  year: string | null;
  front: { name: string; year: string | null };
} {
  const nameCap = `${cardNameCap(name)}cqmin`;
  const nameSize = `min(max(var(--ds-font-size-md), ${cardNameSize(name)}cqmin), ${nameCap})`;
  const frontName = `min(${cardNameSize(name)}cqmin, ${nameCap})`;
  if (year === null) {
    return {
      name: nameSize,
      year: null,
      front: { name: frontName, year: null },
    };
  }
  const yearCap = `${cardYearCap(year)}cqmin`;

  return {
    name: nameSize,
    year: `min(max(var(--ds-font-size-sm), ${CARD_YEAR_SIZE}cqmin), ${yearCap}, ${nameSize})`,
    front: {
      name: frontName,
      year: `min(${CARD_YEAR_SIZE}cqmin, ${yearCap}, ${frontName})`,
    },
  };
}

/** A name's pieces: its words, and each character of a Chinese or Japanese run on its own. */
function namePieces(name: string): NamePiece[] {
  const words = name.trim().split(/\s+/).filter(Boolean);

  return words.flatMap((word, wordIndex) =>
    Array.from(word.matchAll(WORD_PIECE), (match, pieceIndex) => {
      const text = match[0];
      const width = UNSPACED_CHARACTER.test(text)
        ? UNSPACED_CHARACTER_WIDTH
        : Array.from(text).length * DISPLAY_CHARACTER_WIDTH;
      const joinsWord = pieceIndex === 0 && wordIndex > 0;

      return { width, joiner: joinsWord ? DISPLAY_CHARACTER_WIDTH : 0 };
    })
  );
}

/** The size at which the name's widest piece just fills a line, in percent of the card's shorter side. */
function wordFitOf(pieces: NamePiece[]): number {
  const widest = Math.max(
    DISPLAY_CHARACTER_WIDTH,
    ...pieces.map((piece) => piece.width)
  );

  return CARD_TEXT_WIDTH / widest;
}

/**
 * The largest size between `fits`, at which the name wraps to three lines, and `wraps`, at which
 * it needs more. The line count only grows with the size, so the range is halved down to it.
 */
function largestKeepingLines({
  pieces,
  fits,
  wraps,
}: {
  pieces: NamePiece[];
  fits: number;
  wraps: number;
}): number {
  let largest = fits;
  let smallestWrapping = wraps;
  for (let step = 0; step < NAME_SEARCH_STEPS; step++) {
    const middle = (largest + smallestWrapping) / 2;
    if (nameLines({ pieces, size: middle }) <= CARD_NAME_LINES) {
      largest = middle;
    } else {
      smallestWrapping = middle;
    }
  }
  return largest;
}

/** How many lines a greedy wrap of the pieces at `size` takes, a piece wider than a line on its own. */
function nameLines({
  pieces,
  size,
}: {
  pieces: NamePiece[];
  size: number;
}): number {
  const lineWidth = CARD_TEXT_WIDTH / size;
  let lines = 0;
  let current = 0;
  for (const piece of pieces) {
    if (lines > 0 && current + piece.joiner + piece.width <= lineWidth) {
      current += piece.joiner + piece.width;
    } else {
      lines += 1;
      current = piece.width;
    }
  }
  return lines;
}

/** `value` rounded down to hundredths, so a cap written in CSS never exceeds it. */
function hundredthsBelow(value: number): number {
  return Math.floor(value * 100) / 100;
}

/**
 * The flat front's size in the square it stands in, in the square's container units: its long
 * side takes `longSide` percent of the square's width, as long as that leaves `margin` pixels of
 * its height free, and the other side follows the aspect.
 */
export function flatFrontSize({
  aspect,
  longSide,
  margin,
}: {
  aspect: number;
  longSide: number;
  margin: number;
}): { width: string; height: string } {
  if (aspect >= 1) {
    const width = `min(${longSide}cqw, (100cqh - ${margin}px) * ${aspect})`;
    return { width, height: `calc(${width} / ${aspect})` };
  }

  const height = `min(${longSide}cqw, 100cqh - ${margin}px)`;
  return { width: `calc(${height} * ${aspect})`, height };
}

/**
 * The image `sizes` of the flat front: the widest it is drawn, `longSide` percent of a square as
 * wide as the page (820 px or less), or on a wider window as wide as the game page or a
 * collection's pane draws it, whichever is more. Where the square is narrower, as in the phone
 * sheet or on a tall window's game page, the browser may choose one size more than it needs.
 */
export function flatFrontSizes({
  aspect,
  longSide,
}: {
  aspect: number;
  longSide: number;
}): string {
  const share = hundredthsBelow((longSide / 100) * Math.min(aspect, 1));

  const pagePx = Math.ceil(WIDE_STAGE_PX * share);

  return `(max-width: 820px) calc((100vw - 32px) * ${share}), max(${pagePx}px, ${PANE_STAGE_SVH}svh * ${share})`;
}

function rendererFront({
  front,
  card,
}: {
  front: DisplayedFront;
  card: TitleCard;
}): string | TitleCard {
  if (front.kind === "cover" || front.kind === "cutout") {
    return front.url;
  }
  if (front.kind === "placeholder") {
    return PLACEHOLDER_COVER_PATH;
  }

  return card;
}

/**
 * The 3D box's input: the stored box with its front as shown now, a title card in the colours the
 * stylesheet resolved. Null for a box with no size, or before the stylesheet can be read.
 */
export function boxInputFor({
  box,
  front,
  scene,
  name,
  year,
}: {
  box: GameBoxView;
  front: DisplayedFront;
  scene: SceneStyle | null;
  name: string;
  year: number | null;
}): GameBoxInput | null {
  if (box.size === null || scene === null) {
    return null;
  }

  const card: TitleCard = {
    name,
    year,
    background: scene.card.background,
    ink: scene.card.ink,
  };
  return toGameBoxInput({
    box,
    size: box.size,
    front: rendererFront({ front, card }),
  });
}

/**
 * The flat front's name for assistive technology, whether it shows the cover, a pouch's cutout or
 * the title card.
 */
export function boxCoverName(name: string): string {
  return `${name} box cover`;
}

/** The flat view's image and its alt text naming the game, or null when it shows the title card. */
export function flatImageOf({
  front,
  name,
}: {
  front: DisplayedFront;
  name: string;
}): FlatImageSource | null {
  if (front.kind === "cover") {
    return { src: front.url, srcSet: front.srcSet, alt: boxCoverName(name) };
  }
  if (front.kind === "cutout") {
    return { src: front.url, srcSet: undefined, alt: boxCoverName(name) };
  }
  if (front.kind === "placeholder") {
    return {
      src: PLACEHOLDER_COVER_PATH,
      srcSet: undefined,
      alt: `${name}, cover not ready yet`,
    };
  }

  return null;
}
