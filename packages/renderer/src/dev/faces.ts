/** Three rings round a face's edge, this far apart as a fraction of its shorter side. */
const RING_STEP = 0.05;
const RINGS = 3;
/** How many pixels a millimetre of the package takes in the drawn image. */
const PIXELS_PER_MILLIMETRE = 4;
const INK = "#ffffff";

/** A face to draw: a plain colour with its name, an arrow to its top and marks that show how it is mapped. */
export interface FaceDrawing {
  label: string;
  color: string;
  /** The image's size, in millimetres on the package. */
  width: number;
  height: number;
  /** The share of the width hidden at each side, as beyond a hang tab narrower than its art. */
  hiddenSides?: number;
  /** Where the name and arrow stand, in fractions of the image from its top left. Defaults to the middle. */
  labelAt?: { x: number; y: number };
  /** An edge to follow instead of the image's own, in fractions of the image from its top left. */
  outline?: ReadonlyArray<readonly [number, number]>;
  /** Follows the largest circle in the image instead of its edge, as a round lid cuts it. */
  round?: boolean;
}

/**
 * Draws a face for a sample and returns it as a data URL. The name and the
 * corner letters read backwards when a face is mirrored, the arrow shows which
 * way is up, the three rings are cut short where a face is cropped or stretched,
 * and the squares show a seam or a shear.
 */
export function drawFace(face: FaceDrawing): string {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(face.width * PIXELS_PER_MILLIMETRE);
  canvas.height = Math.round(face.height * PIXELS_PER_MILLIMETRE);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("The browser gave no 2D canvas context");

  context.fillStyle = face.color;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.strokeStyle = INK;
  context.fillStyle = INK;
  context.textAlign = "center";
  context.textBaseline = "middle";
  drawSquares(context);
  drawRings({ context, face });
  drawLabel({ context, face });
  if (!face.outline && !face.round) drawCorners({ context, face });
  return canvas.toDataURL();
}

/** Faint squares of one size in both directions, counted from the image's centre. */
function drawSquares(context: CanvasRenderingContext2D): void {
  const { width, height } = context.canvas;
  const step = 10 * PIXELS_PER_MILLIMETRE;
  context.save();
  context.globalAlpha = 0.25;
  context.lineWidth = 2;
  context.beginPath();
  for (let x = (width / 2) % step; x < width; x += step) {
    context.moveTo(x, 0);
    context.lineTo(x, height);
  }
  for (let y = (height / 2) % step; y < height; y += step) {
    context.moveTo(0, y);
    context.lineTo(width, y);
  }
  context.stroke();
  context.restore();
}

function drawRings({
  context,
  face,
}: {
  context: CanvasRenderingContext2D;
  face: FaceDrawing;
}): void {
  const { width, height } = context.canvas;
  const step = Math.min(width, height) * RING_STEP;
  const lineWidth = step * 0.4;
  const { outline } = face;
  if (outline) {
    // One line along the outline: half of it lies outside, where the pouch is cut.
    context.lineWidth = step * 1.5;
    context.lineJoin = "round";
    context.beginPath();
    for (const [x, y] of outline) context.lineTo(x * width, y * height);
    context.closePath();
    context.stroke();
    return;
  }

  context.lineWidth = lineWidth;
  const side = width * (face.hiddenSides ?? 0);
  for (let ring = 0; ring < RINGS; ring += 1) {
    const inset = lineWidth / 2 + ring * step;
    if (face.round) {
      context.beginPath();
      context.arc(
        width / 2,
        height / 2,
        Math.min(width, height) / 2 - inset,
        0,
        2 * Math.PI
      );
      context.stroke();
    } else {
      context.strokeRect(
        side + inset,
        inset,
        width - 2 * (side + inset),
        height - 2 * inset
      );
    }
  }
}

/** The name with an arrow over it that points to the image's top. */
function drawLabel({
  context,
  face,
}: {
  context: CanvasRenderingContext2D;
  face: FaceDrawing;
}): void {
  const { width, height } = context.canvas;
  const room = width * (1 - 2 * (face.hiddenSides ?? 0)) * 0.6;
  const size = Math.min(height * 0.2, room / (face.label.length * 0.62));
  const at = face.labelAt ?? { x: 0.5, y: 0.5 };
  const x = width * at.x;
  const y = height * at.y;

  context.font = `700 ${size}px system-ui, sans-serif`;
  context.fillText(face.label, x, y + size * 0.4);
  context.beginPath();
  context.moveTo(x, y - size);
  context.lineTo(x + size * 0.4, y - size * 0.2);
  context.lineTo(x - size * 0.4, y - size * 0.2);
  context.closePath();
  context.fill();
}

/** A letter in each corner, A to D clockwise from the top left. */
function drawCorners({
  context,
  face,
}: {
  context: CanvasRenderingContext2D;
  face: FaceDrawing;
}): void {
  const { width, height } = context.canvas;
  const size = Math.min(width, height) * 0.12;
  const inset = Math.min(width, height) * RING_STEP * RINGS + size * 0.7;
  const left = width * (face.hiddenSides ?? 0) + inset;
  context.font = `700 ${size}px system-ui, sans-serif`;
  context.fillText("A", left, inset);
  context.fillText("B", width - left, inset);
  context.fillText("C", width - left, height - inset);
  context.fillText("D", left, height - inset);
}
