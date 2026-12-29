import { DEFAULT_CAMERA } from "../scene/GameBoxScene.js";
import { mountGameBox } from "../scene/mountGameBox.js";
import type { CameraPosition, GameBoxOptions } from "../types.js";
import { isSampleName, SAMPLES, type SampleName } from "./samples.js";

declare const __COMFORTAA_LATIN_URL__: string;
declare const __COMFORTAA_GREEK_URL__: string;

/** The turn a sample rests at when `?yaw` gives none, so its front and one side show. */
const DEFAULT_YAW = -0.5;

/** Reads `?cam=x,y,z`, in world units, defaulting to where the game page's camera rests. */
function parseCamera(value: string | null): CameraPosition {
  const [x, y, z] = (value ?? "").split(",").map(Number);
  if (x === undefined || y === undefined || z === undefined)
    return DEFAULT_CAMERA;
  if (![x, y, z].every(Number.isFinite)) return DEFAULT_CAMERA;

  return { x, y, z };
}

/** Reads `?yaw=<radians>`. */
function parseYaw(value: string | null): number {
  const yaw = Number(value ?? DEFAULT_YAW);
  return Number.isFinite(yaw) ? yaw : DEFAULT_YAW;
}

/** Reads `?shape=<sample>`, defaulting to the plain box. */
function parseSample(value: string | null): SampleName {
  if (value !== null && isSampleName(value)) return value;

  return "box";
}

/**
 * Registers the card font the way the web app's stylesheet does: declared, and
 * loaded only when something draws in it, so the card's wait for it is exercised.
 */
function registerCardFont(): void {
  const subsets = [
    { url: __COMFORTAA_LATIN_URL__, unicodeRange: "U+0000-00FF" },
    { url: __COMFORTAA_GREEK_URL__, unicodeRange: "U+0370-03FF" },
  ];
  for (const { url, unicodeRange } of subsets) {
    document.fonts.add(
      new FontFace("Comfortaa", `url(${JSON.stringify(url)})`, {
        weight: "700",
        unicodeRange,
      })
    );
  }
}

const element = document.getElementById("renderer");
if (!element) throw new Error("dev.html is missing the #renderer pane");

// The box is frozen at one angle, so two screenshots compare like with like.
// `?spin` lets it swing around its front for a look at motion and aliasing,
// centred on `?yaw` only when it is given.
const query = new URLSearchParams(window.location.search);
const yaw = parseYaw(query.get("yaw"));
const camera = parseCamera(query.get("cam"));
const sample = parseSample(query.get("shape"));

registerCardFont();

for (const link of document.querySelectorAll<HTMLAnchorElement>(
  "nav a[data-shape]"
)) {
  const target = new URLSearchParams(query);
  target.set("shape", link.dataset.shape ?? "box");
  link.href = `?${target.toString()}`;
  if (link.dataset.shape === sample) link.setAttribute("aria-current", "page");
}

const options: GameBoxOptions = {
  autoRotate: query.has("spin"),
  cameraPosition: camera,
  keyboard: {
    label: "Sample box",
    description:
      "Arrow keys turn and tilt the box, plus and minus zoom, Home resets the view.",
    className: "box-canvas",
  },
  onLoad: ({ failedArtwork }) => {
    // Read by the smoke test to know when the frame is final. For a title card
    // sample it is set after the card's first draw, which waits up to
    // FONT_WAIT_MS for its font, so it can come well after mount.
    document.body.dataset.rendererLoaded =
      failedArtwork.length === 0 ? "ok" : failedArtwork.join(",");
  },
  onFailure: (reason) => {
    document.body.dataset.rendererFailure = reason;
  },
  onSlow: () => {
    document.body.dataset.rendererSlow = "true";
  },
};
if (!query.has("spin") || query.has("yaw")) options.yaw = yaw;

mountGameBox({ element, game: SAMPLES[sample](), options });
