import type { IUniform, MeshPhysicalMaterial } from "three";
import { patchShader, type ShaderSource } from "../material/shaderPatch.js";
import { STUDIO_EXPOSURE } from "../scene/studio.js";
import { CARD_TONE_GLSL } from "./cardTone.js";

const FRAGMENT_DECLARATIONS = `#include <common>
uniform float uCardFace;
${CARD_TONE_GLSL}`;

// A title card's surface comes out at its own colour, shaded only by how squarely it faces the
// camera (cardTone.ts), rather than lit by the studio. A double-sided pouch turns the normal
// of a back face towards the camera.
const FRAGMENT_CARD = `#include <opaque_fragment>
if (uCardFace > 0.5) {
  float cardFacing = dot(normalize(vNormal) * faceDirection, normalize(vViewPosition));
  gl_FragColor.rgb = cardRadiance(diffuseColor.rgb * cardShade(cardFacing));
}`;

/**
 * Patches a MeshPhysicalMaterial program so it draws its colour, `diffuseColor`
 * (the material's colour times its map), at the card's tone while `uCardFace` is
 * 1. Throws when a target chunk is missing, like `patchBoxShader`.
 */
export function patchCardShader(shader: ShaderSource): void {
  patchShader({
    shader,
    vertex: [],
    fragment: [
      { chunk: "#include <common>", replacement: FRAGMENT_DECLARATIONS },
      { chunk: "#include <opaque_fragment>", replacement: FRAGMENT_CARD },
    ],
  });
}

/**
 * The title-card treatment for a round tin, tube or bag, as `BoxMaterial` gives
 * a box: while the package's colours are a title card's, every one of its
 * surfaces draws at the card's colour, the card's own texture on the front and
 * the painted colour elsewhere, instead of lit. One flag serves every material
 * of the package.
 */
export class CardSurface {
  readonly #flag: IUniform<number> = { value: 0 };
  readonly #exposure: IUniform<number> = { value: STUDIO_EXPOSURE };
  readonly #materials: MeshPhysicalMaterial[] = [];

  /** Adds the card treatment to `material`, after any patch it already has. */
  apply(material: MeshPhysicalMaterial): void {
    const previous = material.onBeforeCompile;
    const previousKey = material.customProgramCacheKey();
    material.onBeforeCompile = (shader, renderer) => {
      previous.call(material, shader, renderer);
      shader.uniforms.uCardFace = this.#flag;
      shader.uniforms.uCardExposure = this.#exposure;
      patchCardShader(shader);
    };
    material.customProgramCacheKey = () => `${previousKey}|meeplewall-card`;
    this.#materials.push(material);
  }

  /** Draws every surface at the card's colour while `shown`, else lit. */
  setShown({ shown }: { shown: boolean }): void {
    this.#flag.value = shown ? 1 : 0;
  }

  get shown(): boolean {
    return this.#flag.value === 1;
  }

  /** The materials it treats, for a test to check none is left lit. */
  get materials(): readonly MeshPhysicalMaterial[] {
    return this.#materials;
  }
}
