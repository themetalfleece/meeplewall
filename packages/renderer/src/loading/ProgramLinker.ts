import {
  type Camera,
  Light,
  Mesh,
  type WebGLProgram as RendererProgram,
  Scene,
  type WebGLRenderer,
} from "three";
import { whenCaughtUp } from "./whenCaughtUp.js";

/** How long between two looks at whether the last programs are linked. */
const POLL_MS = 4;

/** How long one task may read programs before the rest wait for the next one. */
const TASK_BUDGET_MS = 8;

/** `KHR_parallel_shader_compile`'s constant, which lib.dom leaves out. */
const COMPLETION_STATUS_KHR = 0x91b1;

/**
 * Links shader programs ahead of the frame that needs them. three.js asks for a
 * program's log the first time it draws with it, which blocks the page until the
 * browser has linked it: most of what a mount costs. Starting every program
 * first and waiting for the browser between tasks leaves the page free.
 */
export class ProgramLinker {
  readonly #renderer: WebGLRenderer;
  /** Programs started and not yet read, in the order they were started. */
  readonly #linking = new Set<RendererProgram>();
  /** Who to tell once every program in `#linking` is linked. */
  #waiting: Array<() => void> = [];
  /** Drops the wait under way, or null when there is none. */
  #cancelWait: (() => void) | null = null;

  constructor({ renderer }: { renderer: WebGLRenderer }) {
    this.#renderer = renderer;
  }

  /**
   * Runs `draw` with the renderer compiling what it is asked to draw instead of
   * drawing it, and calls `onLinked` once those programs are linked: at once
   * when none is new and none is being linked. The render targets `draw` sets
   * hold, since a program depends on the target it draws into. A call made
   * during another's wait joins it, and both are told together, in turn: what
   * the first then draws would hold up the second's programs.
   */
  link({ draw, onLinked }: { draw: () => void; onLinked: () => void }): void {
    const known = new Set(this.#programs());
    this.#compileInstead(draw);
    for (const program of this.#programs()) {
      if (!known.has(program)) this.#linking.add(program);
    }
    if (this.#linking.size === 0) {
      onLinked();
      return;
    }

    this.#waiting.push(onLinked);
    this.#wait();
  }

  /** Tells no one any more, for a caller that frees the renderer. */
  dispose(): void {
    this.#cancelWait?.();
    this.#cancelWait = null;
    this.#waiting = [];
    this.#linking.clear();
  }

  #programs(): readonly RendererProgram[] {
    return this.#renderer.info.programs ?? [];
  }

  #compileInstead(draw: () => void): void {
    const renderer = this.#renderer;
    const { render, clear } = renderer;
    renderer.render = (scene, camera) => {
      if (scene instanceof Scene) this.#compileShadows({ scene, camera });
      renderer.compile(scene, camera);
    };
    // Clearing is drawing too, and the wait for the programs would include it.
    renderer.clear = () => undefined;
    try {
      draw();
    } finally {
      renderer.render = render;
      renderer.clear = clear;
    }
  }

  /**
   * `compile` leaves out the material three.js draws a shadow map with, so the
   * shadow maps are run the same way: each draw they ask for is compiled.
   */
  #compileShadows({ scene, camera }: { scene: Scene; camera: Camera }): void {
    const renderer = this.#renderer;
    const lights: Light[] = [];
    scene.traverseVisible((object) => {
      if (object instanceof Light && object.castShadow) lights.push(object);
    });
    if (lights.length === 0) return;

    // The shadow camera culls by world position, which only a draw works out.
    scene.updateMatrixWorld();
    const { renderBufferDirect } = renderer;
    renderer.renderBufferDirect = (
      shadowCamera,
      _scene,
      geometry,
      material
    ) => {
      renderer.compile(new Mesh(geometry, material), shadowCamera, scene);
    };
    try {
      renderer.shadowMap.render(lights, scene, camera);
    } finally {
      renderer.renderBufferDirect = renderBufferDirect;
    }
  }

  /**
   * A browser that links in parallel says when each program is done. One that
   * does not links them in the order it was told, so it is done with them once
   * it has caught up.
   */
  #wait(): void {
    this.#cancelWait?.();
    this.#cancelWait = whenCaughtUp({
      renderer: this.#renderer,
      onCaughtUp: () => this.#poll(),
    });
  }

  #poll(): void {
    if ([...this.#linking].every((program) => this.#isLinked(program))) {
      this.#read();
      return;
    }
    const timer = setTimeout(() => this.#poll(), POLL_MS);
    this.#cancelWait = () => clearTimeout(timer);
  }

  #isLinked({ program }: RendererProgram): boolean {
    const context = this.#renderer.getContext();
    if (context.isContextLost()) return true;
    if (!context.getExtension("KHR_parallel_shader_compile")) return true;
    // three.js clears the field when it deletes a program, as when its box is gone.
    if (!(program instanceof WebGLProgram)) return true;
    return context.getProgramParameter(program, COMPLETION_STATUS_KHR) === true;
  }

  /**
   * Has three.js read each program's log, uniforms and attributes, which it
   * otherwise does in the first frame that draws with it. The browser answers
   * each read slowly behind a frame's drawing, so they are done here, a few to
   * a task.
   */
  #read(): void {
    const start = performance.now();
    for (const program of this.#linking) {
      if (performance.now() - start >= TASK_BUDGET_MS) {
        this.#wait();
        return;
      }
      if (this.#programs().includes(program)) program.getUniforms();
      this.#linking.delete(program);
    }
    this.#cancelWait = null;
    const waiting = this.#waiting;
    this.#waiting = [];
    for (const onLinked of waiting) onLinked();
  }
}
