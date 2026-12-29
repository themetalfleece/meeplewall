/** What a drawn cover needs of its game. */
export interface CoverArtInput {
  /** Picks the colours and the scene, so a game always gets the same cover. */
  id: number;
  name: string;
  /** Printed under the picture, or null for none. */
  designer: string | null;
  /** The box's front in millimetres, as its cover is printed: landscape when wider than tall. */
  widthMm: number;
  heightMm: number;
}

/** Four colours of one cover: its sky, its two layers of scenery and its lettering. */
interface Palette {
  sky: string;
  far: string;
  near: string;
  ink: string;
}

interface Canvas {
  width: number;
  height: number;
}

interface SceneInput extends Canvas {
  palette: Palette;
  /** Gives the next number in [0, 1) of the game's own sequence. */
  random: () => number;
}

/** The long side of a drawn cover, in pixels: a little over the largest size the pipeline keeps. */
const LONG_SIDE = 1200;
/** The share of a cover's height its title band takes. */
const TITLE_BAND_SHARE = 0.34;
/** A bold sans capital's width over its size, on the generous side so a line never overflows. */
const LETTER_WIDTH = 0.84;
const LINE_HEIGHT = 1.08;

const PALETTES: readonly [Palette, ...Palette[]] = [
  { sky: "#f4c95d", far: "#dd7230", near: "#854d27", ink: "#2e1f27" },
  { sky: "#9ad1d4", far: "#3d7ea6", near: "#16425b", ink: "#fdfcdc" },
  { sky: "#e9c7b0", far: "#b5525c", near: "#5c1a33", ink: "#fff4e6" },
  { sky: "#cfe1b9", far: "#6a994e", near: "#2d4a22", ink: "#fefae0" },
  { sky: "#2b2d5b", far: "#6b5ca5", near: "#17172f", ink: "#ffd972" },
  { sky: "#f7ede2", far: "#84a59d", near: "#3a5a57", ink: "#d1495b" },
  { sky: "#d62839", far: "#8d0f1f", near: "#33080e", ink: "#fbe8a6" },
  { sky: "#12343b", far: "#2d8a7b", near: "#071b1f", ink: "#e1b382" },
  { sky: "#bfd7ea", far: "#7a8fb8", near: "#33415c", ink: "#ffffff" },
  { sky: "#1c1c1c", far: "#4d4d4d", near: "#0a0a0a", ink: "#f2b134" },
];

/** A small seeded generator (mulberry32): the same seed always gives the same numbers. */
function randomFrom(seed: number): () => number {
  let state = seed;

  return () => {
    state = (state + 0x6d2b79f5) % 0x1_0000_0000;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);

    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x1_0000_0000;
  };
}

function round(value: number): string {
  return value.toFixed(1);
}

function polygon({
  points,
  fill,
}: {
  points: readonly (readonly [number, number])[];
  fill: string;
}): string {
  const list = points.map(([x, y]) => `${round(x)},${round(y)}`).join(" ");

  return `<polygon points="${list}" fill="${fill}"/>`;
}

function hills({ width, height, palette, random }: SceneInput): string {
  function range({ base, fill }: { base: number; fill: string }): string {
    const points: [number, number][] = [[0, height]];
    const peaks = 6;
    for (let index = 0; index <= peaks; index += 1) {
      const lift = (0.06 + random() * 0.2) * height;
      points.push([(index / peaks) * width, base * height - lift]);
    }
    points.push([width, height]);

    return polygon({ points, fill });
  }

  const sunX = width * (0.25 + random() * 0.5);
  return [
    `<circle cx="${round(sunX)}" cy="${round(height * 0.5)}" r="${round(width * 0.17)}" fill="${palette.ink}" opacity="0.85"/>`,
    range({ base: 0.8, fill: palette.far }),
    range({ base: 0.95, fill: palette.near }),
  ].join("");
}

function sunburst({ width, height, palette }: SceneInput): string {
  const centre: [number, number] = [width / 2, height * 0.72];
  const reach = width + height;
  const rays = 14;
  const wedges: string[] = [];
  for (let index = 0; index < rays; index += 1) {
    const from = (index / rays) * 2 * Math.PI;
    const to = from + Math.PI / rays;
    wedges.push(
      polygon({
        points: [
          centre,
          [
            centre[0] + reach * Math.cos(from),
            centre[1] + reach * Math.sin(from),
          ],
          [centre[0] + reach * Math.cos(to), centre[1] + reach * Math.sin(to)],
        ],
        fill: palette.far,
      })
    );
  }

  return `${wedges.join("")}<circle cx="${round(centre[0])}" cy="${round(centre[1])}" r="${round(width * 0.2)}" fill="${palette.near}"/>`;
}

function hexagons({ width, height, palette, random }: SceneInput): string {
  const radius = width / 7;
  const columnStep = radius * Math.sqrt(3);
  const cells: string[] = [];
  let row = 0;
  for (let y = height * 0.4; y < height + radius; y += radius * 1.5, row += 1) {
    const shift = row % 2 === 0 ? 0 : columnStep / 2;
    for (let x = shift; x < width + radius; x += columnStep) {
      const points: [number, number][] = [];
      for (let corner = 0; corner < 6; corner += 1) {
        const angle = (corner / 6) * 2 * Math.PI + Math.PI / 6;
        points.push([
          x + radius * 0.94 * Math.cos(angle),
          y + radius * 0.94 * Math.sin(angle),
        ]);
      }
      const fill = random() < 0.5 ? palette.far : palette.near;
      cells.push(polygon({ points, fill }));
    }
  }

  return cells.join("");
}

function skyline({ width, height, palette, random }: SceneInput): string {
  function row({ tallest, fill }: { tallest: number; fill: string }): string {
    const blocks: string[] = [];
    for (let x = 0; x < width; ) {
      const blockWidth = width * (0.08 + random() * 0.1);
      const blockHeight = height * tallest * (0.45 + random() * 0.55);
      blocks.push(
        `<rect x="${round(x)}" y="${round(height - blockHeight)}" width="${round(blockWidth + 1)}" height="${round(blockHeight)}" fill="${fill}"/>`
      );
      x += blockWidth;
    }

    return blocks.join("");
  }

  return (
    row({ tallest: 0.58, fill: palette.far }) +
    row({ tallest: 0.36, fill: palette.near })
  );
}

function waves({ width, height, palette }: SceneInput): string {
  const bands: string[] = [];
  for (let index = 0; index < 5; index += 1) {
    const y = height * (0.52 + index * 0.1);
    const swing = height * 0.05;
    const quarter = width / 4;
    const fill = index % 2 === 0 ? palette.far : palette.near;
    bands.push(
      `<path d="M0 ${round(y)} q${round(quarter / 2)} ${round(-swing)} ${round(quarter)} 0 t${round(quarter)} 0 t${round(quarter)} 0 t${round(quarter)} 0 V${height} H0 Z" fill="${fill}"/>`
    );
  }

  return bands.join("");
}

function tiles({ width, height, palette, random }: SceneInput): string {
  const size = width / 6;
  const squares: string[] = [];
  for (let y = height * 0.38; y < height; y += size) {
    for (let x = 0; x < width; x += size) {
      const fill = random() < 0.5 ? palette.far : palette.near;
      squares.push(
        `<rect x="${round(x + 4)}" y="${round(y + 4)}" width="${round(size - 8)}" height="${round(size - 8)}" rx="10" fill="${fill}"/>`
      );
    }
  }

  return squares.join("");
}

const SCENES: readonly [
  (input: SceneInput) => string,
  ...((input: SceneInput) => string)[],
] = [hills, sunburst, hexagons, skyline, waves, tiles];

function escapeText(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

/** `name` broken between words into lines of at most `limit` letters; a longer word has its own. */
function wrapWords({ name, limit }: { name: string; limit: number }): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of name.split(" ")) {
    const longer = line === "" ? word : `${line} ${word}`;
    if (longer.length > limit && line !== "") {
      lines.push(line);
      line = word;
    } else {
      line = longer;
    }
  }

  return [...lines, line];
}

/** The title's lines at the largest size that fits its band. */
function fitTitle({ name, width, height }: { name: string } & Canvas): {
  lines: string[];
  size: number;
} {
  const room = { width: width * 0.88, height: height * TITLE_BAND_SHARE * 0.8 };
  let best = { lines: [name], size: 0 };
  for (let limit = 1; limit <= name.length; limit += 1) {
    const lines = wrapWords({ name, limit });
    const longest = Math.max(...lines.map((line) => line.length));
    const size = Math.min(
      room.width / (longest * LETTER_WIDTH),
      room.height / (lines.length * LINE_HEIGHT)
    );
    if (size > best.size) {
      best = { lines, size };
    }
  }

  return best;
}

/**
 * An original cover for a development game, as an SVG: a flat scene in the game's own colours
 * under its title. It copies no publisher's art, so it can live in a public repository and stand
 * in for a real cover on a developer's machine.
 */
export function drawCover({
  id,
  name,
  designer,
  widthMm,
  heightMm,
}: CoverArtInput): string {
  const scale = LONG_SIDE / Math.max(widthMm, heightMm);
  const width = Math.round(widthMm * scale);
  const height = Math.round(heightMm * scale);
  const random = randomFrom(id);
  const palette =
    PALETTES[Math.floor(random() * PALETTES.length)] ?? PALETTES[0];
  const scene = SCENES[Math.floor(random() * SCENES.length)] ?? SCENES[0];
  const { lines, size } = fitTitle({
    name: name.toUpperCase(),
    width,
    height,
  });
  const titleTop =
    (height * TITLE_BAND_SHARE - lines.length * size * LINE_HEIGHT) / 2;
  const title = lines.map(
    (line, index) =>
      `<text x="${round(width / 2)}" y="${round(titleTop + size * (0.88 + index * LINE_HEIGHT))}" font-size="${round(size)}" font-weight="800">${escapeText(line)}</text>`
  );
  const creditSize = Math.min(width, height) * 0.045;
  const credit =
    designer === null
      ? ""
      : `<text x="${round(width / 2)}" y="${round(height - creditSize)}" font-size="${round(creditSize)}" font-weight="600">${escapeText(designer)}</text>`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `<rect width="${width}" height="${height}" fill="${palette.sky}"/>`,
    scene({ width, height, palette, random }),
    `<rect width="${width}" height="${round(height * TITLE_BAND_SHARE)}" fill="${palette.near}"/>`,
    `<rect y="${round(height - creditSize * 2.6)}" width="${width}" height="${round(creditSize * 2.6)}" fill="${palette.near}"/>`,
    `<g fill="${palette.ink}" font-family="DejaVu Sans, Verdana, sans-serif" text-anchor="middle">`,
    ...title,
    credit,
    "</g></svg>",
  ].join("");
}
