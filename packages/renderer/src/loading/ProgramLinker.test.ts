// @vitest-environment jsdom
import {
  BoxGeometry,
  DirectionalLight,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ProgramLinker } from "./ProgramLinker.js";

/** One program per material the fake renderer compiles, read when three would read its log. */
const gpu = vi.hoisted(() => {
  const waits: Array<() => void> = [];
  const compiled: unknown[] = [];
  const read: number[] = [];
  return { waits, compiled, read, drawn: 0, cleared: 0, linked: true };
});

vi.mock("./whenCaughtUp.js", () => ({
  whenCaughtUp: ({ onCaughtUp }: { onCaughtUp: () => void }) => {
    gpu.waits.push(onCaughtUp);
    return () => {
      gpu.waits.splice(gpu.waits.indexOf(onCaughtUp), 1);
    };
  },
}));

vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class FakeRenderer {
    readonly info: { programs: object[] } = { programs: [] };
    /** Draws each mesh into the map with a material of its own, as three does. */
    readonly shadowMap = {
      render: () =>
        this.renderBufferDirect(
          new actual.PerspectiveCamera(),
          null,
          new actual.BufferGeometry(),
          shadowMaterial
        ),
    };
    getContext() {
      return {
        isContextLost: () => false,
        getExtension: () => ({}),
        getProgramParameter: () => gpu.linked,
      };
    }
    compile(object: InstanceType<typeof actual.Object3D>): void {
      object.traverse((child) => {
        if (!(child instanceof actual.Mesh)) return;
        const { material } = child;
        if (gpu.compiled.includes(material)) return;
        const index = gpu.compiled.push(material) - 1;
        this.info.programs.push({
          program: new WebGLProgram(),
          getUniforms: () => gpu.read.push(index),
        });
      });
    }
    render(): void {
      gpu.drawn += 1;
    }
    renderBufferDirect(...drawing: unknown[]): void {
      gpu.drawn += drawing.length;
    }
    clear(): void {
      gpu.cleared += 1;
    }
  }
  const shadowMaterial = new actual.MeshDepthMaterial();
  return { ...actual, WebGLRenderer: FakeRenderer };
});

beforeEach(() => {
  gpu.waits.splice(0);
  gpu.compiled.splice(0);
  gpu.read.splice(0);
  Object.assign(gpu, { drawn: 0, cleared: 0, linked: true });
  vi.useFakeTimers();
  vi.stubGlobal("WebGLProgram", class {});
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function catchUp(): void {
  for (const onCaughtUp of gpu.waits.splice(0)) onCaughtUp();
}

function sceneOf(material: MeshBasicMaterial): Scene {
  const scene = new Scene();
  scene.add(new Mesh(new BoxGeometry(), material));
  return scene;
}

function linkScene({
  linker,
  renderer,
  scene,
}: {
  linker: ProgramLinker;
  renderer: WebGLRenderer;
  scene: Scene;
}) {
  const onLinked = vi.fn();
  linker.link({
    draw: () => {
      renderer.clear();
      renderer.render(scene, new PerspectiveCamera());
    },
    onLinked,
  });
  return onLinked;
}

describe("ProgramLinker", () => {
  it("compiles what a draw would use without drawing or clearing, and gives the renderer back", () => {
    const renderer = new WebGLRenderer();
    const linker = new ProgramLinker({ renderer });
    const material = new MeshBasicMaterial();
    linkScene({ linker, renderer, scene: sceneOf(material) });

    expect(gpu.compiled).toEqual([material]);
    expect(gpu.drawn).toBe(0);
    expect(gpu.cleared).toBe(0);

    renderer.clear();
    renderer.render(new Scene(), new PerspectiveCamera());
    expect(gpu.drawn).toBe(1);
    expect(gpu.cleared).toBe(1);
  });

  it("compiles the shadow map's material too, which three's own compile leaves out", () => {
    const renderer = new WebGLRenderer();
    const scene = sceneOf(new MeshBasicMaterial());
    const light = new DirectionalLight();
    light.castShadow = true;
    scene.add(light);
    linkScene({ linker: new ProgramLinker({ renderer }), renderer, scene });

    expect(gpu.compiled).toHaveLength(2);
    expect(gpu.compiled).toContainEqual(
      expect.objectContaining({ isMeshDepthMaterial: true })
    );
    expect(gpu.drawn).toBe(0);
  });

  it("waits until every program is linked, and reads each before it says so", () => {
    gpu.linked = false;
    const renderer = new WebGLRenderer();
    const linker = new ProgramLinker({ renderer });
    const onLinked = linkScene({
      linker,
      renderer,
      scene: sceneOf(new MeshBasicMaterial()),
    });
    catchUp();
    vi.advanceTimersByTime(500);
    expect(gpu.read).toEqual([]);
    expect(onLinked).not.toHaveBeenCalled();

    gpu.linked = true;
    vi.advanceTimersByTime(500);
    expect(gpu.read).toEqual([0]);
    expect(onLinked).toHaveBeenCalledOnce();
  });

  it("answers at once when every program is already linked", () => {
    const renderer = new WebGLRenderer();
    const linker = new ProgramLinker({ renderer });
    const scene = sceneOf(new MeshBasicMaterial());
    linkScene({ linker, renderer, scene });
    catchUp();

    expect(linkScene({ linker, renderer, scene })).toHaveBeenCalledOnce();
  });

  it("joins a call that starts nothing new to a wait under way, and tells both together", () => {
    const renderer = new WebGLRenderer();
    const linker = new ProgramLinker({ renderer });
    const scene = sceneOf(new MeshBasicMaterial());
    const first = linkScene({ linker, renderer, scene });
    const second = linkScene({ linker, renderer, scene });
    expect(second).not.toHaveBeenCalled();
    expect(gpu.waits).toHaveLength(1);

    catchUp();
    expect(first).toHaveBeenCalledOnce();
    expect(second).toHaveBeenCalledOnce();
  });

  it("tells no one once disposed", () => {
    const renderer = new WebGLRenderer();
    const linker = new ProgramLinker({ renderer });
    const onLinked = linkScene({
      linker,
      renderer,
      scene: sceneOf(new MeshBasicMaterial()),
    });
    linker.dispose();
    catchUp();
    vi.advanceTimersByTime(500);
    expect(onLinked).not.toHaveBeenCalled();
  });
});
