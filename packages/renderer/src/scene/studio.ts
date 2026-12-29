import {
  ACESFilmicToneMapping,
  DirectionalLight,
  HemisphereLight,
  MathUtils,
  PMREMGenerator,
  PointLight,
  type Scene,
  SRGBColorSpace,
  type Texture,
  Vector3,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import type { CameraPosition } from "../types.js";

const STUDIO_MAIN_LIGHT_INTENSITY = 5;
const UP = new Vector3(0, 1, 0);
/** Reused for each placement, since the stage places the light every frame. */
const right = new Vector3();
/** How far the highlight light sits to the camera's right and above it, in world units. */
const FOLLOW_LIGHT_RIGHT = 2.5;
const FOLLOW_LIGHT_UP = 3;

/** The exposure the look was tuned at, under ACES filmic tone mapping. */
export const STUDIO_EXPOSURE = 1.05;

/**
 * Tone maps and encodes a renderer's output as the look was tuned: ACES filmic
 * at `STUDIO_EXPOSURE`, in sRGB. The stage and the wall both take it, so a
 * texture's colour comes out the same on either.
 */
export function applyStudioOutput(renderer: WebGLRenderer): void {
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = STUDIO_EXPOSURE;
  renderer.outputColorSpace = SRGBColorSpace;
}

/** The game page's camera's vertical field of view. */
export const STUDIO_FOV_DEGREES = 35;

/** Where the game page's camera rests, up and to the right of the box's front, looking at its centre. */
export const STUDIO_CAMERA: CameraPosition = { x: 3, y: 2.1, z: 6.2 };

const STUDIO_CAMERA_DIRECTION = new Vector3(
  STUDIO_CAMERA.x,
  STUDIO_CAMERA.y,
  STUDIO_CAMERA.z
).normalize();
/** How far the camera turns from its resting view before the turn fill starts, and where it is whole. */
const TURN_FILL_START = MathUtils.degToRad(40);
const TURN_FILL_END = MathUtils.degToRad(120);
const TURN_FILL_INTENSITY = 2.4;

/**
 * The reflection studio the look was tuned under, as an environment map. Newer
 * three.js lights the room far brighter and lowers it by 3.5 units, which washes
 * out the cover, so both are put back to the dimmer, centred room.
 *
 * It is drawn twice, the first time with a renderer that only compiles
 * (`ProgramLinker`): that starts the programs the map needs and gives a blank
 * map of the same size, which the box's own programs can be compiled against.
 */
export class StudioEnvironment {
  readonly #generator: PMREMGenerator;
  readonly #room: RoomEnvironment;
  #target: WebGLRenderTarget | null = null;
  #finished = false;

  constructor({ renderer }: { renderer: WebGLRenderer }) {
    this.#generator = new PMREMGenerator(renderer);
    this.#room = new RoomEnvironment();
    this.#room.position.y = 0;
    this.#room.traverse((child) => {
      if (child instanceof PointLight)
        child.intensity = STUDIO_MAIN_LIGHT_INTENSITY;
    });
  }

  /** Draws the map in place of the last one, and returns it. */
  draw(): Texture {
    this.#target?.dispose();
    this.#target = this.#generator.fromScene(this.#room, 0.04);
    return this.#target.texture;
  }

  /** Frees what `draw` works with, and keeps the map: for once it has its picture. */
  finish(): void {
    if (this.#finished) return;

    this.#finished = true;
    this.#room.dispose();
    this.#generator.dispose();
  }

  dispose(): void {
    this.finish();
    this.#target?.dispose();
    this.#target = null;
  }
}

/**
 * Adds the studio's lights to `scene`: a sky fill, the key light, a cool rim and
 * an under-fill, and returns the highlight light the caller keeps beside its
 * camera. The key light casts the contact shadow only when `castShadow` is set.
 */
export function addStudioLights({
  scene,
  castShadow,
}: {
  scene: Scene;
  castShadow: boolean;
}): DirectionalLight {
  scene.add(new HemisphereLight("#cfd6e6", "#0a0a0b", 0.35));

  const key = new DirectionalLight("#fff6ec", 2.4);
  key.position.set(4, 7, 5);
  if (castShadow) {
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 30;
    key.shadow.camera.left = -6;
    key.shadow.camera.right = 6;
    key.shadow.camera.top = 6;
    key.shadow.camera.bottom = -6;
    key.shadow.bias = -0.0004;
    key.shadow.radius = 6;
  }
  scene.add(key);

  const rim = new DirectionalLight("#8fb4ff", 1);
  rim.position.set(-5, 3, -4);
  scene.add(rim);

  // Under-fill, so the bottom face is legible when the box is turned over.
  const under = new DirectionalLight("#aeb6c6", 0.55);
  under.position.set(-1.5, -5, 2.5);
  scene.add(under);

  // Follows the camera, so whichever face is in view keeps a specular sheen.
  const follow = new DirectionalLight("#fff6ec", 1.15);
  follow.target.position.set(0, 0, 0);
  scene.add(follow, follow.target);
  return follow;
}

/**
 * Parks the highlight light up and to the side of a camera for a glancing
 * specular lobe: the stage moves it with its camera each frame, and the wall
 * parks it once where the stage's camera rests, so a face comes out as lit on
 * the wall as on the stage at rest. A wall camera looks straight at each face,
 * and a light beside it would put the face at its specular peak and wash it out.
 */
export function placeFollowLight({
  light,
  cameraPosition,
  cameraDirection,
}: {
  light: DirectionalLight;
  cameraPosition: Vector3;
  /** Where the camera looks, of unit length. */
  cameraDirection: Vector3;
}): void {
  right.crossVectors(cameraDirection, UP).normalize();
  light.position
    .copy(cameraPosition)
    .addScaledVector(right, FOLLOW_LIGHT_RIGHT)
    .addScaledVector(UP, FOLLOW_LIGHT_UP);
}

/**
 * The light that keeps the back and the far side readable. The studio's lights
 * stand on the side the camera rests on, so a face turned away from them comes
 * out nearly black. It is dark until `placeTurnFill` brings it up.
 */
export function addTurnFill(scene: Scene): DirectionalLight {
  const fill = new DirectionalLight("#fff6ec", 0);
  scene.add(fill, fill.target);
  return fill;
}

/**
 * Shines the turn fill from the camera, brighter the further round the box the
 * camera has gone from where it rests, and off within `TURN_FILL_START` of it,
 * so the look at rest is the studio's own.
 */
export function placeTurnFill({
  light,
  cameraPosition,
}: {
  light: DirectionalLight;
  cameraPosition: Vector3;
}): void {
  light.position.copy(cameraPosition);
  const angle = cameraPosition.angleTo(STUDIO_CAMERA_DIRECTION);
  light.intensity =
    TURN_FILL_INTENSITY *
    MathUtils.smoothstep(angle, TURN_FILL_START, TURN_FILL_END);
}

/** Parks the highlight light where the stage's camera puts it at rest, looking at the box's centre. */
export function placeRestingFollowLight(light: DirectionalLight): void {
  const cameraPosition = new Vector3(
    STUDIO_CAMERA.x,
    STUDIO_CAMERA.y,
    STUDIO_CAMERA.z
  );
  placeFollowLight({
    light,
    cameraPosition,
    cameraDirection: cameraPosition.clone().negate().normalize(),
  });
}
