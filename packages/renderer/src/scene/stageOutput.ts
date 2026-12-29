import {
  type Camera,
  Color,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  type Scene,
  ShadowMaterial,
  SRGBColorSpace,
  SrcAlphaFactor,
  ZeroFactor,
} from "three";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { cssColorBytes, parseHexColor } from "../material/color.js";
import {
  patchShader,
  replaceChunk,
  type ShaderSource,
} from "../material/shaderPatch.js";

/** The stage colour when the page passes none, or one `cssColorBytes` cannot read. */
export const DEFAULT_BACKGROUND = "#0b0b0c";

const READ_CHUNK = "gl_FragColor = texture2D( tDiffuse, vUv );";
const COLOR_SPACE_CHUNK = "// color space";
const SHADOW_MAIN_CHUNK = "void main() {";
const SHADOW_MASK_CHUNK =
  "gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );";

/** The share of the footprint's radius the floor shadow keeps its full strength over. */
const SHADOW_START = 0.4;
/** How far past the footprint the floor shadow is gone, in world units. */
const SHADOW_OVERHANG = 0.5;

/**
 * Renders the scene into a target cleared to the stage colour with alpha 0, for
 * `StageOutputPass` to read.
 *
 * The clear colour is set only once the target is bound. three converts it for
 * whatever is bound when it is set, so set while the screen is bound it would be
 * stored in sRGB and the sRGB transfer at the end would apply twice, lightening
 * the stage (`#241c22` would show as `#695d66`). `RenderPass`'s own clear colour
 * is set before it binds the target, so it is not used.
 *
 * The renderer's own clear colour is put back afterwards. `SMAAPass` clears its
 * edge buffer with it, and a stage colour there would read as edges everywhere,
 * softening the whole box.
 */
export class StageRenderPass extends RenderPass {
  readonly #stageColor: Color;
  readonly #savedClearColor = new Color();

  constructor({
    scene,
    camera,
    stageColor,
  }: {
    scene: Scene;
    camera: Camera;
    /** A CSS colour, as the page draws the stage. One it cannot read draws `DEFAULT_BACKGROUND`. */
    stageColor: string;
  }) {
    super(scene, camera);
    this.#stageColor = readStageColor(stageColor);
  }

  // three's own signature, positional parameters and all, taken whole.
  override render(...pass: Parameters<RenderPass["render"]>): void {
    const [renderer, , readBuffer] = pass;
    renderer.getClearColor(this.#savedClearColor);
    const savedClearAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(readBuffer);
    renderer.setClearColor(this.#stageColor, 0);
    super.render(...pass);
    renderer.setClearColor(this.#savedClearColor, savedClearAlpha);
  }
}

/**
 * The stage colour as three holds it. A colour three cannot parse would leave
 * `new Color` at white, a white stage, so it falls back to the default instead.
 */
function readStageColor(css: string): Color {
  const [red, green, blue] =
    cssColorBytes(css) ?? parseHexColor(DEFAULT_BACKGROUND);
  return new Color().setRGB(red / 255, green / 255, blue / 255, SRGBColorSpace);
}

/**
 * The scene's last pass: tone mapping and the sRGB transfer, as `OutputPass`
 * does, but only where the package covers the pixel.
 *
 * The scene renders into a target cleared to the stage colour with alpha 0. The
 * package's opaque faces write alpha 1 and the floor shadow leaves alpha alone
 * (`createStageShadowMaterial`), so alpha is the package's coverage. Tone mapping
 * is blended in by that coverage: the package is mapped exactly as before, while
 * the stage and the shadow darkening it keep the colour the page passed in.
 * Mapping the stage too would turn the blush `#fff1ec` into a grey near
 * `#e6e2df`, and it would no longer meet the flat view it replaces.
 */
export class StageOutputPass extends OutputPass {
  constructor() {
    super();
    const withStage = replaceChunk({
      source: this.material.fragmentShader,
      chunk: READ_CHUNK,
      replacement: `${READ_CHUNK}
      vec3 stageColor = gl_FragColor.rgb;
      float coverage = clamp( gl_FragColor.a, 0.0, 1.0 );`,
    });
    this.material.fragmentShader = replaceChunk({
      source: withStage,
      chunk: COLOR_SPACE_CHUNK,
      replacement: `gl_FragColor = vec4( mix( stageColor, gl_FragColor.rgb, coverage ), 1.0 );
      ${COLOR_SPACE_CHUNK}`,
    });
  }
}

/** Where the floor's shadow fades: whole up to `start` from the package's centre, gone past `end`. */
export interface ShadowReach {
  start: number;
  end: number;
}

/**
 * How far a floor shadow reaches round a package whose footprint fits a circle
 * of `footprintRadius`, in world units. It holds near the package's foot and is
 * gone a little past it: the key light throws a tall box's shadow nearly as far
 * as the box is high, which would run out of the square and be cut at its edge,
 * and would show at rest as a wedge with a hard top edge beside the box.
 */
export function shadowReach(footprintRadius: number): ShadowReach {
  return {
    start: footprintRadius * SHADOW_START,
    end: footprintRadius + SHADOW_OVERHANG,
  };
}

/** Fades the shadow `ShadowMaterial` draws by how far a point of the floor is from its middle. */
export function patchFloorShader(shader: ShaderSource): void {
  patchShader({
    shader,
    vertex: [
      {
        chunk: SHADOW_MAIN_CHUNK,
        replacement: `varying vec2 vFloor;
      ${SHADOW_MAIN_CHUNK}
        vFloor = position.xy;`,
      },
    ],
    fragment: [
      {
        chunk: SHADOW_MAIN_CHUNK,
        replacement: `struct ShadowReach { float start; float end; };
      uniform ShadowReach uShadowReach;
      varying vec2 vFloor;
      ${SHADOW_MAIN_CHUNK}`,
      },
      {
        chunk: SHADOW_MASK_CHUNK,
        replacement: `${SHADOW_MASK_CHUNK}
        gl_FragColor.a *= 1.0 - smoothstep( uShadowReach.start, uShadowReach.end, length( vFloor ) );`,
      },
    ],
  });
}

/**
 * The floor's shadow catcher, for a plane centred under the package. It darkens
 * the colour under it as a plain `ShadowMaterial` does, fading out over `reach`,
 * which the caller may change in place. It leaves the target's alpha untouched,
 * so a shadowed pixel still counts as stage for `StageOutputPass`.
 */
export function createStageShadowMaterial({
  opacity,
  reach,
}: {
  opacity: number;
  reach: ShadowReach;
}): ShadowMaterial {
  const material = new ShadowMaterial({ opacity });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uShadowReach = { value: reach };
    patchFloorShader(shader);
  };
  material.blending = CustomBlending;
  material.blendSrc = SrcAlphaFactor;
  material.blendDst = OneMinusSrcAlphaFactor;
  material.blendSrcAlpha = ZeroFactor;
  material.blendDstAlpha = OneFactor;
  return material;
}
