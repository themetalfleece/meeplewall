import type { BoxSize, GameBoxInput } from "../types.js";
import { drawFace } from "./faces.js";

const FRONT = "#1f5f8b";
const BACK = "#7a3b69";
const SPINE = "#2e7d4f";
const TOP = "#b5651d";
const BOTTOM = "#5b4b8a";
const LABEL = "#a33b3b";

/** The top and bottom of the pouch's round end, as a fraction of its height. */
const COMET_HEAD_TOP = 0.06;
const COMET_HEAD_BOTTOM = 0.94;
const COMET_ASPECT = 1.7;

/**
 * A comet, invented for the pouch: a round head of many short edges, and three
 * uneven tails whose sharp tips and deep notches the mesher must triangulate.
 */
function cometOutline(): Array<readonly [number, number]> {
  const radius = (COMET_HEAD_BOTTOM - COMET_HEAD_TOP) / 2;
  const middle = COMET_HEAD_TOP + radius;
  const radiusAcross = radius / COMET_ASPECT;
  const steps = 28;
  const head = Array.from({ length: steps + 1 }, (_, step) => {
    // From the head's top, round its left side, to its bottom.
    const angle = -Math.PI / 2 - (step / steps) * Math.PI;
    return [
      radiusAcross * (1 + Math.cos(angle)),
      middle + radius * Math.sin(angle),
    ] as const;
  });
  return [
    ...head,
    [0.88, 0.99],
    [0.58, 0.72],
    [0.8, 0.55],
    [0.56, 0.42],
    [0.99, 0.01],
  ];
}

/** The five faces of a box this size, each in a colour of its own. */
function covers({
  width,
  height,
  depth,
}: BoxSize): Required<GameBoxInput["covers"]> {
  return {
    front: drawFace({ label: "FRONT", color: FRONT, width, height }),
    back: drawFace({ label: "BACK", color: BACK, width, height }),
    spine: drawFace({ label: "SPINE", color: SPINE, width: depth, height }),
    top: drawFace({ label: "TOP", color: TOP, width, height: depth }),
    bottom: drawFace({ label: "BOTTOM", color: BOTTOM, width, height: depth }),
  };
}

/** The dev page's samples, one or more of every package shape. Each is drawn when it is asked for. */
export const SAMPLES = {
  box: () => {
    const size = { width: 270, height: 310, depth: 90 };
    return {
      size,
      covers: {
        ...covers(size),
        // Wider than its face, so its sides are cropped and its outer rings are cut there.
        back: drawFace({
          label: "BACK, CROPPED",
          color: BACK,
          width: size.width * 1.2,
          height: size.height,
        }),
      },
      sideColor: "#182828",
      edgeColor: "#0e1818",
    };
  },
  "hang-tab": () => {
    const size = { width: 94, height: 127, depth: 20 };
    const heightFraction = 0.176;
    const widthFraction = 0.7;
    return {
      shape: {
        kind: "box",
        hangTab: {
          url: drawFace({
            label: "FLAP",
            color: LABEL,
            width: size.width,
            height: size.height * heightFraction,
            hiddenSides: (1 - widthFraction) / 2,
            labelAt: { x: 0.5, y: 0.3 },
          }),
          heightFraction,
          widthFraction,
          cornerRadius: 0.42,
          hole: {
            left: 0.3,
            top: 0.62,
            right: 0.7,
            bottom: 0.84,
            circleRadius: 0.12,
          },
        },
      },
      size,
      covers: covers(size),
      sideColor: "#d82818",
      edgeColor: "#82180e",
    };
  },
  "rect-tin": () => {
    const size = { width: 102, height: 143, depth: 38 };
    return {
      shape: { kind: "rect-tin", cornerRadius: 0.155 },
      size,
      covers: covers(size),
      sideColor: "#181818",
      edgeColor: "#0e0e0e",
    };
  },
  "round-tin": () => {
    const size = { width: 130, height: 130, depth: 50 };
    return {
      shape: {
        kind: "round-tin",
        diameter: 130,
        height: 45,
        label: drawFace({
          label: "LID",
          color: LABEL,
          width: 130,
          height: 130,
          round: true,
        }),
      },
      size,
      covers: covers(size),
      sideColor: "#a59339",
      edgeColor: "#635822",
    };
  },
  tube: () => {
    const size = { width: 148, height: 212, depth: 56 };
    const diameter = 90;
    const height = 150;
    return {
      shape: {
        kind: "tube",
        diameter,
        height,
        // The whole way round, so its middle faces the front and its rings meet at the back.
        label: drawFace({
          label: "LABEL",
          color: LABEL,
          width: Math.PI * diameter,
          height,
        }),
      },
      size,
      covers: covers(size),
      sideColor: "#614b46",
      edgeColor: "#3a2d2a",
    };
  },
  "foil-bag": () => {
    const size = { width: 140, height: 200, depth: 30 };
    return {
      shape: { kind: "foil-bag" },
      size,
      covers: covers(size),
      sideColor: "#c81808",
      edgeColor: "#780e05",
    };
  },
  pouch: () => {
    const size = { width: 145, height: 215, depth: 49 };
    const outline = cometOutline();
    return {
      shape: {
        kind: "pouch",
        cutout: drawFace({
          label: "CUTOUT",
          color: LABEL,
          width: size.height,
          height: size.height / COMET_ASPECT,
          outline,
          labelAt: { x: 0.3, y: 0.5 },
        }),
        outline: { aspect: COMET_ASPECT, points: outline },
      },
      size,
      covers: covers(size),
      sideColor: "#9b9f85",
      edgeColor: "#5d5f50",
    };
  },
  // A designed card instead of a cover, with an invented name long enough to wrap.
  "title-card": () => ({
    size: { width: 296, height: 296, depth: 72 },
    covers: {
      front: {
        name: "The Cartwrights of Quillhaven: Special Edition",
        year: 2023,
        background: "#c4473d",
        ink: "#ffffff",
      },
    },
    sideColor: "#000000",
    edgeColor: "#000000",
  }),
  // A card with an invented Greek name, no year and an upright box. Its colours are a shelf's.
  "title-card-greek": () => ({
    size: { width: 190, height: 270, depth: 45 },
    covers: {
      front: {
        name: "Τα Φανάρια της Κρυόπολης",
        year: null,
        background: "#2f6f5e",
        ink: "#fdf7f2",
      },
    },
    sideColor: "#000000",
    edgeColor: "#000000",
  }),
} satisfies Record<string, () => GameBoxInput>;

export type SampleName = keyof typeof SAMPLES;

export function isSampleName(value: string): value is SampleName {
  return Object.hasOwn(SAMPLES, value);
}
