/** Edge length of the generated grain tile, in texels. */
export const PAPER_GRAIN_SIZE = 256;

const SEED = 0x2f6e2b1;
const OCTAVES = 4;

/**
 * Generates a tiling greyscale RGBA tile of fractal value noise, used as a bump
 * map so the coated card catches light unevenly. Deterministic, so every box
 * shares the same grain and screenshots are reproducible.
 */
export function generatePaperGrain(
  size: number = PAPER_GRAIN_SIZE
): Uint8Array {
  if (!Number.isInteger(size) || size <= 0) {
    throw new RangeError(`Grain size must be a positive integer, got ${size}`);
  }

  const lattice = randomLattice(size);
  const levels = new Float64Array(size * size);
  let amplitude = 0.5;
  let frequency = size / 8;
  for (let octave = 0; octave < OCTAVES; octave++) {
    addOctave({
      levels,
      lattice,
      amplitude,
      axis: gridAxis({ size, frequency }),
    });
    frequency *= 2;
    amplitude *= 0.5;
  }

  const pixels = new Uint8Array(size * size * 4);
  for (let index = 0; index < levels.length; index++) {
    const value = levels[index] ?? 0;
    const level = Math.max(0, Math.min(255, Math.round(value * 255)));
    const offset = index * 4;
    pixels[offset] = level;
    pixels[offset + 1] = level;
    pixels[offset + 2] = level;
    pixels[offset + 3] = 255;
  }

  return pixels;
}

/** Uniform values in [0, 1] from a fixed linear congruential generator. */
function randomLattice(size: number): Float32Array {
  let state = SEED;
  const lattice = new Float32Array(size * size);
  for (let index = 0; index < lattice.length; index++) {
    state = (state * 1103515245 + 12345) & 0x7fffffff;
    lattice[index] = state / 0x7fffffff;
  }
  return lattice;
}

/** Where each texel of one row or column falls between the lattice's points. */
interface GridAxis {
  /** The lattice points before and after the texel, wrapped to the tile. */
  before: Uint32Array;
  after: Uint32Array;
  /** How far between the two, smoothed. */
  amount: Float64Array;
}

/**
 * The tile's rows and columns share one axis, worked out once per octave: the
 * grain is made while a box mounts, and doing this for every texel took 20 ms.
 */
function gridAxis({
  size,
  frequency,
}: {
  size: number;
  frequency: number;
}): GridAxis {
  const before = new Uint32Array(size);
  const after = new Uint32Array(size);
  const amount = new Float64Array(size);
  for (let texel = 0; texel < size; texel++) {
    const position = (texel / size) * frequency;
    const cell = Math.floor(position);
    const fraction = position - cell;
    before[texel] = cell % size;
    after[texel] = (cell + 1) % size;
    amount[texel] = fraction * fraction * (3 - 2 * fraction);
  }
  return { before, after, amount };
}

/** Adds one octave of smoothed lattice noise to every texel. */
function addOctave({
  levels,
  lattice,
  amplitude,
  axis,
}: {
  levels: Float64Array;
  lattice: Float32Array;
  amplitude: number;
  axis: GridAxis;
}): void {
  const { before, after, amount } = axis;
  const size = before.length;
  for (let y = 0; y < size; y++) {
    const topRow = (before[y] ?? 0) * size;
    const bottomRow = (after[y] ?? 0) * size;
    const amountY = amount[y] ?? 0;
    for (let x = 0; x < size; x++) {
      const left = before[x] ?? 0;
      const right = after[x] ?? 0;
      const amountX = amount[x] ?? 0;
      const topLeft = lattice[topRow + left] ?? 0;
      const topRight = lattice[topRow + right] ?? 0;
      const bottomLeft = lattice[bottomRow + left] ?? 0;
      const bottomRight = lattice[bottomRow + right] ?? 0;
      const top = topLeft + (topRight - topLeft) * amountX;
      const bottom = bottomLeft + (bottomRight - bottomLeft) * amountX;
      const index = y * size + x;
      levels[index] =
        (levels[index] ?? 0) + (top + (bottom - top) * amountY) * amplitude;
    }
  }
}
