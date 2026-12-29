import type { Object3D } from "three";
import type { ArtworkTexture } from "../loading/ArtworkLoader.js";
import type { GameBoxInput, PackageArtwork } from "../types.js";

/** A texture arriving for one artwork, or null when it is cleared. */
export interface ArtworkChange {
  artwork: PackageArtwork;
  texture: ArtworkTexture | null;
}

/** A package's stand-in colours, and whether a title card gave them. */
export type PackageColors = Pick<GameBoxInput, "sideColor" | "edgeColor"> & {
  /**
   * The colours are a title card's: a box draws its front and every face with
   * no artwork at the card's own colour rather than lit (`cardTone.ts`).
   */
  isTitleCard?: boolean | undefined;
};

/** One package's meshes. The scene owns the textures it is shown, not the model. */
export interface PackageModel {
  /** Centred on the origin, front towards +z. */
  readonly object: Object3D;
  showArtwork(change: ArtworkChange): void;
  paint(colors: PackageColors): void;
  /** Frees the model's own geometry and materials. */
  dispose(): void;
}
