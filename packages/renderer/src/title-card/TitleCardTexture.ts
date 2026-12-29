import { CanvasTexture, ClampToEdgeWrapping, SRGBColorSpace } from "three";
import type { TitleCard } from "../types.js";
import {
  drawWhenFontReady,
  type FontLoading,
  isValidFont,
} from "./fontWait.js";
import {
  DEFAULT_TITLE_CARD_FONT,
  layoutTitleCard,
  TITLE_CARD_FONT_WEIGHT,
  type TitleCardLayout,
} from "./titleCard.js";

/** The card's long side in pixels, the size a processed cover is capped at. */
const LONG_SIDE = 1024;
/**
 * What a card's colour or text falls back to when the canvas cannot read it. A
 * canvas ignores such a fill and keeps the one before, which would paint the
 * card in its last ink or hide the text in the card's colour.
 */
const UNREADABLE_BACKGROUND = "#000000";
const UNREADABLE_INK = "#ffffff";
/** How long the first drawing waits for the font before using a fallback. */
export const FONT_WAIT_MS = 500;

/**
 * Draws a title card onto a canvas texture. It waits briefly for the card's font
 * so the first drawing is usually in it, and draws again when the font arrives
 * after that. Owns its texture; a new aspect replaces it, since a texture keeps
 * the size it was first uploaded at.
 */
export class TitleCardTexture {
  readonly #fontFamily: string;
  readonly #anisotropy: number;
  readonly #onDraw: (texture: CanvasTexture<HTMLCanvasElement>) => void;
  readonly #onFailure: (cause?: unknown) => void;
  #card: TitleCard;
  #aspect: number;
  #textWidth: number;
  #texture: CanvasTexture<HTMLCanvasElement>;
  /** Whether `#texture` holds a drawing yet. */
  #drawn = false;
  /** Counts card changes, so a font that arrives for an older card draws nothing. */
  #request = 0;
  #disposed = false;

  constructor({
    card,
    aspect,
    textWidth,
    fontFamily,
    anisotropy,
    onDraw,
    onFailure,
  }: {
    card: TitleCard;
    /** Width over height of the face the card covers. */
    aspect: number;
    /** The share of the card's width its text may use, centred. */
    textWidth: number;
    /** A CSS font family list. One the browser cannot parse draws in `DEFAULT_TITLE_CARD_FONT`. */
    fontFamily: string;
    anisotropy: number;
    /** Called after every drawing, with the texture to show. */
    onDraw: (texture: CanvasTexture<HTMLCanvasElement>) => void;
    /**
     * Called instead of `onDraw` when a drawing fails: the canvas gives no 2D
     * context, with no cause, or drawing throws, with what it threw as `cause`.
     */
    onFailure: (cause?: unknown) => void;
  }) {
    this.#card = card;
    this.#aspect = aspect;
    this.#textWidth = textWidth;
    this.#fontFamily = usableFontFamily(fontFamily);
    this.#anisotropy = anisotropy;
    this.#onDraw = onDraw;
    this.#onFailure = onFailure;
    this.#texture = this.#createTexture();
    this.#drawWhenFontReady();
  }

  /** The texture as last drawn, or null before the first drawing. */
  get texture(): CanvasTexture<HTMLCanvasElement> | null {
    return this.#drawn ? this.#texture : null;
  }

  /**
   * Draws again for a changed card, face aspect or text width. True
   * when it starts that drawing, false when nothing changed.
   */
  update({
    card,
    aspect,
    textWidth,
  }: {
    card: TitleCard;
    aspect: number;
    textWidth: number;
  }): boolean {
    const sameCard = JSON.stringify(card) === JSON.stringify(this.#card);
    const sameFace = aspect === this.#aspect && textWidth === this.#textWidth;
    if (sameCard && sameFace) return false;

    this.#card = card;
    this.#textWidth = textWidth;
    if (aspect !== this.#aspect) {
      this.#aspect = aspect;
      this.#texture.dispose();
      this.#texture = this.#createTexture();
      this.#drawn = false;
    }
    this.#drawWhenFontReady();
    return true;
  }

  dispose(): void {
    this.#disposed = true;
    this.#texture.dispose();
  }

  #fontSpec(size: number): string {
    return `${TITLE_CARD_FONT_WEIGHT} ${size}px ${this.#fontFamily}`;
  }

  #drawWhenFontReady(): void {
    this.#request += 1;
    const request = this.#request;
    drawWhenFontReady({
      fonts: documentFonts(),
      font: this.#fontSpec(16),
      text: `${this.#card.name} ${this.#card.year ?? ""}`,
      timeoutMs: FONT_WAIT_MS,
      isCurrent: () => !this.#disposed && request === this.#request,
      draw: () => this.#draw(),
    });
  }

  /**
   * Draws and reports the drawing, or reports a failure when the canvas gives
   * no 2D context or painting throws, passing on what it threw. A drawing can
   * run from a timeout or a font promise, where a throw would reach no caller
   * and the load the scene holds for the card would never be reported.
   */
  #draw(): void {
    let painted: boolean;
    try {
      painted = this.#paint();
    } catch (error) {
      this.#onFailure(error);
      return;
    }
    if (!painted) {
      this.#onFailure();
      return;
    }

    this.#texture.needsUpdate = true;
    this.#drawn = true;
    this.#onDraw(this.#texture);
  }

  /** Paints the card onto the canvas. False when the canvas gives no 2D context. */
  #paint(): boolean {
    const canvas = this.#texture.image;
    const context = canvas.getContext("2d");
    if (!context) return false;

    const { width, height } = canvas;
    const layout = layoutTitleCard({
      name: this.#card.name,
      year: this.#card.year,
      width,
      height,
      textWidth: this.#textWidth,
      measure: ({ text, fontSize }) => {
        context.font = this.#fontSpec(fontSize);
        return context.measureText(text).width;
      },
    });

    context.fillStyle = UNREADABLE_BACKGROUND;
    context.fillStyle = this.#card.background;
    context.fillRect(0, 0, width, height);
    this.#drawText({ context, width, layout });
    return true;
  }

  #drawText({
    context,
    width,
    layout,
  }: {
    context: CanvasRenderingContext2D;
    width: number;
    layout: TitleCardLayout;
  }): void {
    context.fillStyle = UNREADABLE_INK;
    context.fillStyle = this.#card.ink;
    context.textAlign = "center";
    context.textBaseline = "middle";

    context.font = this.#fontSpec(layout.nameSize);
    for (const line of layout.nameLines) {
      context.fillText(line.text, width / 2, line.centerY);
    }
    if (layout.year) {
      context.font = this.#fontSpec(layout.yearSize);
      context.fillText(layout.year.text, width / 2, layout.year.centerY);
    }
  }

  #createTexture(): CanvasTexture<HTMLCanvasElement> {
    const canvas = document.createElement("canvas");
    const portrait = this.#aspect < 1;
    canvas.width = Math.max(
      1,
      Math.round(portrait ? LONG_SIDE * this.#aspect : LONG_SIDE)
    );
    canvas.height = Math.max(
      1,
      Math.round(portrait ? LONG_SIDE : LONG_SIDE / this.#aspect)
    );

    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = this.#anisotropy;
    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = ClampToEdgeWrapping;
    return texture;
  }
}

function documentFonts(): FontLoading | undefined {
  return typeof document === "undefined" ? undefined : document.fonts;
}

/**
 * The family as given, or the default when it is empty or does not parse. A
 * canvas silently ignores a font it cannot parse and keeps its 10px default,
 * which would lay the card out at the wrong size.
 */
function usableFontFamily(family: string): string {
  if (family.trim() === "") return DEFAULT_TITLE_CARD_FONT;

  const font = `${TITLE_CARD_FONT_WEIGHT} 16px ${family}`;
  return isValidFont({ fonts: documentFonts(), font })
    ? family
    : DEFAULT_TITLE_CARD_FONT;
}
