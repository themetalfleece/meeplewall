import {
  MeshPhysicalMaterial,
  type MeshPhysicalMaterialParameters,
  type Texture,
} from "three";
import { createBlankTexture } from "./blankTexture.js";

const WHITE = "#ffffff";

/**
 * A material that prints one piece of artwork, painted a stand-in colour while
 * there is none. It builds and owns its material, which always has a map, a
 * white one while there is no artwork: a map that comes or goes would need
 * another shader program, linked in the frame it is drawn. It shows the texture
 * it is given, never a copy: three.js would upload the image again for one.
 */
export class ArtSurface {
  readonly material: MeshPhysicalMaterial;
  readonly #blank = createBlankTexture();
  #hasArtwork = false;
  #fallbackColor = WHITE;

  constructor({
    materialParameters,
  }: {
    materialParameters: MeshPhysicalMaterialParameters;
  }) {
    this.material = new MeshPhysicalMaterial(materialParameters);
    this.material.map = this.#blank;
  }

  setTexture(texture: Texture | null): void {
    this.#hasArtwork = texture !== null;
    this.material.map = texture ?? this.#blank;
    this.#applyColor();
  }

  setFallbackColor(hex: string): void {
    this.#fallbackColor = hex;
    this.#applyColor();
  }

  dispose(): void {
    this.#blank.dispose();
    this.material.dispose();
  }

  #applyColor(): void {
    this.material.color.set(this.#hasArtwork ? WHITE : this.#fallbackColor);
  }
}
