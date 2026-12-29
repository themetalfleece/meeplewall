import sharp from "sharp";

interface Rgb {
  red: number;
  green: number;
  blue: number;
}

/** A cover drawn in code, and the colours its drawing says the sampler must find. */
export interface CoverFixture {
  format: "jpeg" | "png";
  width: number;
  height: number;
  /** Fills everything outside the middle 60%, so it is most of the image. */
  borderColor: Rgb;
  /** Stripes of equal height that fill the middle 60%, top to bottom. */
  centerStripes: Rgb[];
  sideColor: string;
  edgeColor: string;
}

const CENTER_FRACTION = 0.6;

/** How far a pixel's channels stray from the drawn colour, either way, as a photo's grain does. */
const GRAIN = 4;

// Every channel below is the middle of a 16-level step of sharp's dominant-colour histogram
// (8, 24, 40 and so on), so the grain keeps a stripe within one step and the histogram answers
// the drawn colour itself.
const NEAR_BLACK: Rgb = { red: 8, green: 8, blue: 8 };
const SKY: Rgb = { red: 88, green: 152, blue: 216 };
const BRICK: Rgb = { red: 216, green: 88, blue: 56 };
const AMBER: Rgb = { red: 232, green: 168, blue: 72 };
const NAVY: Rgb = { red: 56, green: 88, blue: 152 };
const CREAM: Rgb = { red: 232, green: 216, blue: 184 };

/**
 * Two drawings with the traits of the covers BGG serves. Neither is a real cover: a publisher's
 * art is not ours to keep here. Each border is a colour the sampler must not answer.
 */
export const COVER_FIXTURES = {
  // A JPEG taller than the cover tier, so every tier scales down. Five of its ten stripes are
  // sky, so the side colour is SKY (#5898d8), and the edge colour is 60% of it: 53, 91, 130.
  tallJpeg: {
    format: "jpeg",
    width: 650,
    height: 1220,
    borderColor: BRICK,
    centerStripes: [SKY, AMBER, SKY, BRICK, SKY, NAVY, SKY, AMBER, SKY, BRICK],
    sideColor: "#5898d8",
    edgeColor: "#355b82",
  },
  // A PNG smaller than the cover tier, so the cover keeps its size. Near black wins its centre's
  // histogram, so the side colour is the average of the ten stripes:
  //   red   (5 * 8 + 2 * 216 + 2 * 232 + 56) / 10 = 99.2
  //   green (5 * 8 + 2 * 88 + 2 * 168 + 88) / 10 = 64
  //   blue  (5 * 8 + 2 * 56 + 2 * 72 + 152) / 10 = 44.8
  // and the edge colour is 60% of that: 59.5, 38.4, 26.9.
  smallPng: {
    format: "png",
    width: 390,
    height: 552,
    borderColor: CREAM,
    centerStripes: [
      NEAR_BLACK,
      BRICK,
      NEAR_BLACK,
      AMBER,
      NEAR_BLACK,
      NAVY,
      NEAR_BLACK,
      BRICK,
      NEAR_BLACK,
      AMBER,
    ],
    sideColor: "#63402d",
    edgeColor: "#3c261b",
  },
} as const satisfies Record<string, CoverFixture>;

/** Whole numbers from -GRAIN to GRAIN, the same sequence on every run. */
function createGrain(): () => number {
  let state = 1;

  return () => {
    state = (state * 48_271) % 2_147_483_647;
    return (state % (2 * GRAIN + 1)) - GRAIN;
  };
}

function colorAt({
  fixture,
  x,
  y,
}: {
  fixture: CoverFixture;
  x: number;
  y: number;
}): Rgb {
  const { width, height, borderColor, centerStripes } = fixture;
  const start = (1 - CENTER_FRACTION) / 2;
  const across = (x / width - start) / CENTER_FRACTION;
  const down = (y / height - start) / CENTER_FRACTION;
  if (across < 0 || across >= 1) {
    return borderColor;
  }

  // Above and below the centre there is no such stripe.
  return centerStripes[Math.floor(down * centerStripes.length)] ?? borderColor;
}

/**
 * Draws and encodes a cover: a progressive JPEG with halved colour resolution, as BGG serves
 * them, or an opaque 8-bit PNG.
 */
export async function drawCoverFixture(fixture: CoverFixture): Promise<Buffer> {
  const { format, width, height } = fixture;
  const pixels = new Uint8Array(width * height * 3);
  const nextGrain = createGrain();
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const { red, green, blue } = colorAt({ fixture, x, y });
      const offset = (y * width + x) * 3;
      pixels[offset] = red + nextGrain();
      pixels[offset + 1] = green + nextGrain();
      pixels[offset + 2] = blue + nextGrain();
    }
  }
  const image = sharp(pixels, { raw: { width, height, channels: 3 } });
  if (format === "png") {
    return image.png().toBuffer();
  }

  return image
    .jpeg({ quality: 90, progressive: true, chromaSubsampling: "4:2:0" })
    .toBuffer();
}
