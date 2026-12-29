import {
  ClampToEdgeWrapping,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
} from "three";
import type { TextureUpload } from "./TextureUploads.js";

/** A texture arriving for one artwork key, or null when it is cleared. */
export interface TextureChange<Artwork extends string> {
  artwork: Artwork;
  texture: Texture<HTMLImageElement> | null;
}

interface ArtworkSlot {
  url: string | undefined;
  /** Loaded texture for `url`, or null while loading, after a failure, or with no URL. */
  texture: Texture<HTMLImageElement> | null;
  /**
   * Counts the slot's URL changes. A load belongs to the generation it started
   * in, so a load of a URL the key left and came back to is still stale.
   */
  generation: number;
}

/**
 * Loads one image per artwork key and drops results for a URL that has since
 * changed, even when the key has come back to it. It reports after each load
 * that leaves nothing in flight, and after the first set of URLs and any
 * changed set that leave nothing in flight, so such a set that requests no
 * image reports at once. A load is in flight until its texture is uploaded, so
 * one it hands on costs the frame that shows it nothing. Owns every texture it
 * loads.
 */
export class ArtworkLoader<Artwork extends string> {
  readonly #artworks: readonly Artwork[];
  readonly #slots = new Map<Artwork, ArtworkSlot>();
  readonly #loader = new TextureLoader();
  readonly #anisotropy: number;
  readonly #upload: (upload: TextureUpload) => void;
  readonly #onTexture: (change: TextureChange<Artwork>) => void;
  readonly #onSettled: (failed: Artwork[]) => void;
  readonly #pending = new Set<Artwork>();
  readonly #failed = new Set<Artwork>();
  #disposed = false;
  /** Whether `setUrls` has run, so the first set reports even when it requests nothing. */
  #everSet = false;

  constructor({
    artworks,
    anisotropy,
    upload,
    onTexture,
    onSettled,
  }: {
    /** Every key, in the order failures are reported. */
    artworks: readonly Artwork[];
    anisotropy: number;
    /** Sends a loaded texture to the graphics card, now or later. */
    upload: (upload: TextureUpload) => void;
    /** Called when a key's texture arrives, or with null when its URL changes. */
    onTexture: (change: TextureChange<Artwork>) => void;
    onSettled: (failed: Artwork[]) => void;
  }) {
    this.#artworks = artworks;
    this.#anisotropy = anisotropy;
    this.#upload = upload;
    this.#onTexture = onTexture;
    this.#onSettled = onSettled;
    for (const artwork of artworks)
      this.#slots.set(artwork, {
        url: undefined,
        texture: null,
        generation: 0,
      });
  }

  texture(artwork: Artwork): Texture<HTMLImageElement> | null {
    return this.#slot(artwork).texture;
  }

  /**
   * Whether URLs have been set and nothing is in flight, so the last report
   * still holds.
   */
  get settled(): boolean {
    return this.#everSet && this.#pending.size === 0;
  }

  /** Starts loading every URL that changed. A key left out is cleared. */
  setUrls(urls: Partial<Record<Artwork, string>>): void {
    const wasLoading = this.#pending.size > 0;
    const firstSet = !this.#everSet;
    this.#everSet = true;
    let changed = false;

    for (const artwork of this.#artworks) {
      const slot = this.#slot(artwork);
      const url = urls[artwork];
      if (url === slot.url) continue;

      changed = true;
      slot.texture?.dispose();
      slot.texture = null;
      slot.url = url;
      slot.generation += 1;
      // The previous URL's load state no longer applies, whether or not a new load starts.
      this.#pending.delete(artwork);
      this.#failed.delete(artwork);
      this.#onTexture({ artwork, texture: null });
      if (url !== undefined)
        this.#load({ artwork, url, generation: slot.generation });
    }

    // The first set and any changed set that leave nothing in flight report
    // here, since no load callback will: one that dropped the last key still
    // loading, one that cleared a key, or one that requests no image at all.
    if (wasLoading || changed || firstSet) this.#reportIfSettled();
  }

  dispose(): void {
    this.#disposed = true;
    for (const slot of this.#slots.values()) slot.texture?.dispose();
  }

  #slot(artwork: Artwork): ArtworkSlot {
    const slot = this.#slots.get(artwork);
    if (!slot) throw new Error(`Unknown artwork key: ${artwork}`);

    return slot;
  }

  #load({
    artwork,
    url,
    generation,
  }: {
    artwork: Artwork;
    url: string;
    generation: number;
  }): void {
    this.#pending.add(artwork);

    this.#loader.load(
      url,
      (texture) => {
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = this.#anisotropy;
        texture.wrapS = ClampToEdgeWrapping;
        texture.wrapT = ClampToEdgeWrapping;
        this.#upload({
          texture,
          isWanted: () => this.#isCurrent({ artwork, generation }),
          onUploaded: () => this.#show({ artwork, generation, texture }),
        });
      },
      undefined,
      () => this.#settle({ artwork, generation, failed: true })
    );
  }

  /** Hands on an uploaded texture, or frees it when its URL has since changed. */
  #show({
    artwork,
    generation,
    texture,
  }: {
    artwork: Artwork;
    generation: number;
    texture: Texture<HTMLImageElement>;
  }): void {
    if (!this.#isCurrent({ artwork, generation })) {
      texture.dispose();
      return;
    }

    this.#slot(artwork).texture = texture;
    this.#onTexture({ artwork, texture });
    this.#settle({ artwork, generation, failed: false });
  }

  /** Whether a load started in `generation` still belongs to the key. */
  #isCurrent({
    artwork,
    generation,
  }: {
    artwork: Artwork;
    generation: number;
  }): boolean {
    return !this.#disposed && this.#slot(artwork).generation === generation;
  }

  /** Records a finished load and reports once nothing is still in flight. */
  #settle({
    artwork,
    generation,
    failed,
  }: {
    artwork: Artwork;
    generation: number;
    failed: boolean;
  }): void {
    if (!this.#isCurrent({ artwork, generation })) return;

    this.#pending.delete(artwork);
    if (failed) this.#failed.add(artwork);
    this.#reportIfSettled();
  }

  #reportIfSettled(): void {
    if (this.#pending.size > 0) return;

    this.#onSettled(
      this.#artworks.filter((artwork) => this.#failed.has(artwork))
    );
  }
}

/** A texture a package can show: a loaded image, or a canvas the renderer drew. */
export type ArtworkTexture =
  Texture<HTMLImageElement> | Texture<HTMLCanvasElement>;

/**
 * Width over height of a loaded image or a drawn canvas, or 1 while either side
 * is 0, since a zero aspect cannot lay out a face.
 */
export function imageAspect(texture: ArtworkTexture): number {
  const image = texture.image;
  const width = "naturalWidth" in image ? image.naturalWidth : image.width;
  const height = "naturalHeight" in image ? image.naturalHeight : image.height;
  if (width <= 0 || height <= 0) return 1;

  return width / height;
}
