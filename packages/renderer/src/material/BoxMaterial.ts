import {
  DataTexture,
  type IUniform,
  LinearFilter,
  LinearMipmapLinearFilter,
  MeshPhysicalMaterial,
  RepeatWrapping,
  RGBAFormat,
  type Texture,
  Vector3,
  Vector4,
} from "three";
import { type ArtworkTexture, imageAspect } from "../loading/ArtworkLoader.js";
import {
  coverFit,
  faceAspect,
  IDENTITY_UV_TRANSFORM,
  type OrientedBox,
  type UvTransform,
} from "../model/dimensions.js";
import type { PackageColors } from "../model/PackageModel.js";
import { STUDIO_EXPOSURE } from "../scene/studio.js";
import type { BoxFace } from "../types.js";
import { createBlankTexture } from "./blankTexture.js";
import { patchBoxShader } from "./boxShader.js";
import { cssColorBytes } from "./color.js";
import { generatePaperGrain, PAPER_GRAIN_SIZE } from "./paperGrain.js";

const BOX_FACES: readonly BoxFace[] = [
  "front",
  "back",
  "spine",
  "top",
  "bottom",
];

/** The surface a box is printed on. */
export type BoxFinish = "card" | "tin";

interface FinishSettings {
  roughness: number;
  clearcoat: number;
  clearcoatRoughness: number;
  envMapIntensity: number;
  bumpScale: number;
}

// A tin is glossier and smoother than coated card, but stays non-metallic so the print survives.
const FINISHES: Record<BoxFinish, FinishSettings> = {
  card: {
    roughness: 0.6,
    clearcoat: 0.45,
    clearcoatRoughness: 0.34,
    envMapIntensity: 1,
    bumpScale: 0.9,
  },
  tin: {
    roughness: 0.34,
    clearcoat: 0.6,
    clearcoatRoughness: 0.2,
    envMapIntensity: 1.25,
    bumpScale: 0.4,
  },
};

/** Which flat colour stands in for each face until its art arrives. */
const FALLBACK_COLOR_KEY: Record<BoxFace, "sideColor" | "edgeColor"> = {
  front: "sideColor",
  back: "edgeColor",
  spine: "sideColor",
  top: "sideColor",
  bottom: "edgeColor",
};

const UNIFORM_SUFFIX: Record<BoxFace, string> = {
  front: "Front",
  back: "Back",
  spine: "Spine",
  top: "Top",
  bottom: "Bottom",
};

/** The grain is pure data, so it is generated once and shared by every mount. */
let paperGrainPixels: Uint8Array | null = null;

interface FaceSlot {
  /** Loaded artwork, or null while it loads, after a failure, or with no URL. */
  texture: ArtworkTexture | null;
  fallback: DataTexture;
  map: IUniform<Texture>;
  fit: IUniform<Vector4>;
  /** 1 while the face shows a title card's colours, which skip the lights (`cardTone.ts`). */
  card: IUniform<number>;
}

/**
 * The single coated-card material shared by all six faces. One material keeps
 * the lighting identical on every face. The textures it shows belong to the caller.
 */
export class BoxMaterial {
  readonly material: MeshPhysicalMaterial;

  readonly #grain: DataTexture;
  readonly #halfExtents: IUniform<Vector3> = {
    value: new Vector3(0.5, 0.5, 0.5),
  };
  readonly #slots: Record<BoxFace, FaceSlot>;
  #box: OrientedBox | null = null;
  #titleCard = false;
  readonly #exposure: IUniform<number> = { value: STUDIO_EXPOSURE };

  constructor() {
    this.#grain = BoxMaterial.#createGrainTexture();
    this.#slots = {
      front: BoxMaterial.#createSlot(),
      back: BoxMaterial.#createSlot(),
      spine: BoxMaterial.#createSlot(),
      top: BoxMaterial.#createSlot(),
      bottom: BoxMaterial.#createSlot(),
    };

    this.material = new MeshPhysicalMaterial({
      color: "#ffffff",
      metalness: 0,
      bumpMap: this.#grain,
    });
    this.setFinish("card");
    this.material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.#uniforms());
      patchBoxShader(shader);
    };
    // Every box compiles to the same program, so they share one.
    this.material.customProgramCacheKey = () => "meeplewall-box";
  }

  /** Points the face projection at new box extents and refits the artwork to them. */
  setBox(box: OrientedBox): void {
    this.#box = box;
    this.#halfExtents.value.set(box.width / 2, box.height / 2, box.depth / 2);
    for (const face of BOX_FACES) this.#refit(face);
  }

  /**
   * Paints each face's stand-in colour, shown until its artwork arrives. Colours
   * a title card gave (`isTitleCard`) come out at the card's own colour on the
   * front and on every face with no artwork of its own, rather than lit.
   */
  setColors(colors: PackageColors): void {
    this.#titleCard = colors.isTitleCard === true;
    for (const face of BOX_FACES) {
      BoxMaterial.#paintFallback({
        texture: this.#slots[face].fallback,
        hex: colors[FALLBACK_COLOR_KEY[face]],
      });
      this.#markCard(face);
    }
  }

  /** Whether `face` is drawn at its card colour rather than lit. */
  isCardFace(face: BoxFace): boolean {
    return this.#slots[face].card.value === 1;
  }

  /** Shows a face's artwork, or its stand-in colour when `texture` is null. */
  setFace({
    face,
    texture,
  }: {
    face: BoxFace;
    texture: ArtworkTexture | null;
  }): void {
    const slot = this.#slots[face];
    slot.texture = texture;
    slot.map.value = texture ?? slot.fallback;
    this.#refit(face);
    this.#markCard(face);
  }

  #markCard(face: BoxFace): void {
    const slot = this.#slots[face];
    const card = this.#titleCard && (face === "front" || slot.texture === null);
    slot.card.value = card ? 1 : 0;
  }

  setFinish(finish: BoxFinish): void {
    Object.assign(this.material, FINISHES[finish]);
  }

  dispose(): void {
    for (const face of BOX_FACES) this.#slots[face].fallback.dispose();
    this.#grain.dispose();
    this.material.dispose();
  }

  #uniforms(): Record<string, IUniform> {
    const uniforms: Record<string, IUniform> = {
      uHalf: this.#halfExtents,
      uCardExposure: this.#exposure,
    };
    for (const face of BOX_FACES) {
      uniforms[`t${UNIFORM_SUFFIX[face]}`] = this.#slots[face].map;
      uniforms[`uFit${UNIFORM_SUFFIX[face]}`] = this.#slots[face].fit;
      uniforms[`uCard${UNIFORM_SUFFIX[face]}`] = this.#slots[face].card;
    }
    return uniforms;
  }

  #refit(face: BoxFace): void {
    const slot = this.#slots[face];
    const transform = this.#fitFor({ face, texture: slot.texture });
    slot.fit.value.set(
      transform.scaleX,
      transform.scaleY,
      transform.offsetX,
      transform.offsetY
    );
  }

  #fitFor({
    face,
    texture,
  }: {
    face: BoxFace;
    texture: ArtworkTexture | null;
  }): UvTransform {
    if (!this.#box || !texture) return IDENTITY_UV_TRANSFORM;

    return coverFit({
      imageAspect: imageAspect(texture),
      targetAspect: faceAspect({ box: this.#box, face }),
    });
  }

  static #createSlot(): FaceSlot {
    // White, as three's own materials start: a tin, tube or bag painted a colour
    // three cannot parse keeps that white, so a plain box does too.
    const fallback = createBlankTexture();
    return {
      texture: null,
      fallback,
      map: { value: fallback },
      fit: { value: new Vector4(1, 1, 0, 0) },
      card: { value: 0 },
    };
  }

  static #paintFallback({
    texture,
    hex,
  }: {
    texture: DataTexture;
    hex: string;
  }): void {
    // A colour it cannot read keeps the stand-in it had rather than throwing.
    const bytes = cssColorBytes(hex);
    if (!bytes) return;

    const [red, green, blue] = bytes;
    const { data } = texture.image;
    if (!data || (data[0] === red && data[1] === green && data[2] === blue))
      return;

    data.set([red, green, blue, 255]);
    texture.needsUpdate = true;
  }

  static #createGrainTexture(): DataTexture {
    paperGrainPixels ??= generatePaperGrain(PAPER_GRAIN_SIZE);

    const texture = new DataTexture(
      paperGrainPixels,
      PAPER_GRAIN_SIZE,
      PAPER_GRAIN_SIZE,
      RGBAFormat
    );
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
    texture.repeat.set(7, 7);
    // Trilinear mipmaps keep the fine grain from shimmering while the box turns.
    texture.generateMipmaps = true;
    texture.minFilter = LinearMipmapLinearFilter;
    texture.magFilter = LinearFilter;
    texture.needsUpdate = true;
    return texture;
  }
}
