// @vitest-environment jsdom
import { Texture, WebGLRenderer } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TextureUploads } from "./TextureUploads.js";

const gpu = vi.hoisted(() => {
  const waits: Array<() => void> = [];
  const uploaded: unknown[] = [];
  return { waits, uploaded, uploadMs: 0, now: 0 };
});

vi.mock("three", async (importOriginal) => ({
  ...(await importOriginal<typeof import("three")>()),
  WebGLRenderer: class {
    initTexture(texture: unknown): void {
      gpu.uploaded.push(texture);
      gpu.now += gpu.uploadMs;
    }
  },
}));

vi.mock("./whenCaughtUp.js", () => ({
  whenCaughtUp: ({ onCaughtUp }: { onCaughtUp: () => void }) => {
    gpu.waits.push(onCaughtUp);
    return () => {
      gpu.waits.splice(gpu.waits.indexOf(onCaughtUp), 1);
    };
  },
}));

beforeEach(() => {
  gpu.waits.splice(0);
  gpu.uploaded.splice(0);
  gpu.now = 0;
  vi.spyOn(performance, "now").mockImplementation(() => gpu.now);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function catchUp(): void {
  for (const onCaughtUp of gpu.waits.splice(0)) onCaughtUp();
}

function addTextures({
  uploads,
  count,
}: {
  uploads: TextureUploads;
  count: number;
}) {
  return Array.from({ length: count }, () => {
    const upload = {
      texture: new Texture(),
      isWanted: () => true,
      onUploaded: vi.fn(),
    };
    uploads.add(upload);
    return upload;
  });
}

describe("TextureUploads", () => {
  it("gives a slow upload a task of its own, each once the browser has caught up", () => {
    gpu.uploadMs = 12;
    const uploads = new TextureUploads({ renderer: new WebGLRenderer() });
    const [first, second] = addTextures({ uploads, count: 2 });
    expect(gpu.uploaded).toEqual([]);

    catchUp();
    expect(gpu.uploaded).toEqual([first?.texture]);
    expect(first?.onUploaded).toHaveBeenCalledOnce();
    expect(second?.onUploaded).not.toHaveBeenCalled();

    catchUp();
    expect(gpu.uploaded).toEqual([first?.texture, second?.texture]);
    expect(gpu.waits).toEqual([]);
  });

  it("uploads quick ones together", () => {
    gpu.uploadMs = 1;
    const uploads = new TextureUploads({ renderer: new WebGLRenderer() });
    addTextures({ uploads, count: 4 });
    catchUp();
    expect(gpu.uploaded).toHaveLength(4);
  });

  it("passes over a texture nothing shows any more, and still says so", () => {
    const uploads = new TextureUploads({ renderer: new WebGLRenderer() });
    const onUploaded = vi.fn();
    uploads.add({ texture: new Texture(), isWanted: () => false, onUploaded });
    catchUp();
    expect(gpu.uploaded).toEqual([]);
    expect(onUploaded).toHaveBeenCalledOnce();
  });

  it("uploads nothing once disposed", () => {
    const uploads = new TextureUploads({ renderer: new WebGLRenderer() });
    const [upload] = addTextures({ uploads, count: 1 });
    uploads.dispose();
    catchUp();
    expect(gpu.uploaded).toEqual([]);
    expect(upload?.onUploaded).not.toHaveBeenCalled();
  });
});
