import type { Texture, WebGLRenderer } from "three";
import { whenCaughtUp } from "./whenCaughtUp.js";

/** How long one task may upload before the rest wait for the next one. */
const TASK_BUDGET_MS = 8;

/** One texture waiting to go to the graphics card. */
export interface TextureUpload {
  texture: Texture;
  /** Whether anything still shows the texture; one nothing shows is not uploaded. */
  isWanted: () => boolean;
  /** Called after the upload, or in its place when the texture is not wanted. */
  onUploaded: () => void;
}

/**
 * Uploads textures a few at a time, each few in a task of their own. three.js uploads a
 * texture in the first frame that draws it, decoding its image there and then,
 * so a box whose images arrive together would hold up that one frame for all of
 * them. A task rather than an animation frame, since a browser drawing WebGL in
 * software gives out no frame until it has caught up with the last.
 */
export class TextureUploads {
  readonly #renderer: WebGLRenderer;
  #waiting: TextureUpload[] = [];
  /** Drops the wait for the next few, or null when there is none. */
  #cancelNext: (() => void) | null = null;

  constructor({ renderer }: { renderer: WebGLRenderer }) {
    this.#renderer = renderer;
  }

  add(upload: TextureUpload): void {
    this.#waiting.push(upload);
    this.#schedule();
  }

  /** Drops what still waits. Its textures were never uploaded, so they hold nothing. */
  dispose(): void {
    this.#waiting = [];
    this.#cancelNext?.();
    this.#cancelNext = null;
  }

  #schedule(): void {
    if (this.#cancelNext !== null || this.#waiting.length === 0) return;

    this.#cancelNext = whenCaughtUp({
      renderer: this.#renderer,
      onCaughtUp: () => {
        this.#cancelNext = null;
        this.#uploadSome();
        this.#schedule();
      },
    });
  }

  #uploadSome(): void {
    const start = performance.now();
    do {
      const upload = this.#waiting.shift();
      if (!upload) return;

      if (upload.isWanted()) this.#renderer.initTexture(upload.texture);
      upload.onUploaded();
    } while (performance.now() - start < TASK_BUDGET_MS);
  }
}
