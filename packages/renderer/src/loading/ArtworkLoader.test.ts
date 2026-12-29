// @vitest-environment jsdom
import { Texture, TextureLoader } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ArtworkLoader, imageAspect } from "./ArtworkLoader.js";
import type { TextureUpload } from "./TextureUploads.js";

type Artwork = "front" | "back";

interface PendingLoad {
  url: string;
  texture: Texture<HTMLImageElement>;
  succeed: () => void;
  fail: () => void;
}

let pendingLoads: PendingLoad[];

beforeEach(() => {
  pendingLoads = [];
  vi.spyOn(TextureLoader.prototype, "load").mockImplementation(
    (url, onLoad, _progress, onError) => {
      const texture = new Texture(document.createElement("img"));
      pendingLoads.push({
        url,
        texture,
        succeed: () => onLoad?.(texture),
        fail: () => onError?.(new Error(`failed ${url}`)),
      });
      return texture;
    }
  );
});

afterEach(() => {
  vi.restoreAllMocks();
});

function pendingLoad(url: string): PendingLoad {
  const load = pendingLoads.find((each) => each.url === url);
  if (!load) throw new Error(`No load in flight for ${url}`);
  return load;
}

function settle({
  url,
  outcome,
}: {
  url: string;
  outcome: "succeed" | "fail";
}): void {
  pendingLoad(url)[outcome]();
}

function createLoader({
  onSettled = vi.fn(),
  onTexture = vi.fn(),
  upload = ({ onUploaded }) => onUploaded(),
}: {
  onSettled?: (failed: Artwork[]) => void;
  onTexture?: ConstructorParameters<
    typeof ArtworkLoader<Artwork>
  >[0]["onTexture"];
  upload?: (upload: TextureUpload) => void;
} = {}): ArtworkLoader<Artwork> {
  return new ArtworkLoader<Artwork>({
    artworks: ["front", "back"],
    anisotropy: 1,
    upload,
    onTexture,
    onSettled,
  });
}

const withBack = { front: "/a/front.webp", back: "/a/back.webp" };
const withoutBack = { front: "/b/front.webp" };

describe("ArtworkLoader load reporting", () => {
  it("reports once every requested key has settled", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });
    loader.setUrls(withBack);

    settle({ url: "/a/front.webp", outcome: "succeed" });
    expect(onSettled).not.toHaveBeenCalled();

    settle({ url: "/a/back.webp", outcome: "fail" });
    expect(onSettled).toHaveBeenCalledWith(["back"]);
  });

  it("still reports after a key that was loading is dropped by the next set", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });
    loader.setUrls(withBack);
    loader.setUrls(withoutBack);

    settle({ url: "/a/back.webp", outcome: "succeed" });
    settle({ url: "/b/front.webp", outcome: "succeed" });

    expect(onSettled).toHaveBeenCalledWith([]);
  });

  it("forgets a failed key that the next set does not ask for", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });
    loader.setUrls(withBack);
    settle({ url: "/a/front.webp", outcome: "succeed" });
    settle({ url: "/a/back.webp", outcome: "fail" });

    loader.setUrls(withoutBack);
    settle({ url: "/b/front.webp", outcome: "succeed" });

    expect(onSettled).toHaveBeenLastCalledWith([]);
  });

  it("reports when the next set drops the only key still loading", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });
    loader.setUrls(withBack);
    settle({ url: "/a/front.webp", outcome: "succeed" });

    loader.setUrls({ front: "/a/front.webp" });

    expect(onSettled).toHaveBeenCalledWith([]);
  });

  it("reports at once when the first set requests no image", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });

    loader.setUrls({});

    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(onSettled).toHaveBeenCalledWith([]);
  });

  it("reports at once when a later set drops every image", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });
    loader.setUrls(withBack);
    settle({ url: "/a/front.webp", outcome: "succeed" });
    settle({ url: "/a/back.webp", outcome: "fail" });
    onSettled.mockClear();

    loader.setUrls({});

    expect(onSettled).toHaveBeenCalledTimes(1);
    expect(onSettled).toHaveBeenCalledWith([]);
  });

  it("waits for the load when the first set requests an image", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });

    loader.setUrls(withoutBack);
    expect(onSettled).not.toHaveBeenCalled();

    settle({ url: "/b/front.webp", outcome: "succeed" });
    expect(onSettled).toHaveBeenCalledWith([]);
  });

  it("stays quiet when a set that requests nothing repeats", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });
    loader.setUrls({});
    onSettled.mockClear();

    loader.setUrls({});

    expect(onSettled).not.toHaveBeenCalled();
  });

  it("stays quiet when a set changes nothing that was loading", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });
    loader.setUrls(withBack);
    settle({ url: "/a/front.webp", outcome: "succeed" });
    settle({ url: "/a/back.webp", outcome: "succeed" });
    onSettled.mockClear();

    loader.setUrls({ ...withBack });

    expect(onSettled).not.toHaveBeenCalled();
  });

  it("ignores a stale load that settles after the key moved on", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });
    loader.setUrls(withBack);
    loader.setUrls({ front: "/a/front.webp", back: "/c/back.webp" });

    settle({ url: "/a/back.webp", outcome: "fail" });
    settle({ url: "/a/front.webp", outcome: "succeed" });
    expect(onSettled).not.toHaveBeenCalled();

    settle({ url: "/c/back.webp", outcome: "succeed" });
    expect(onSettled).toHaveBeenCalledWith([]);
  });

  it("ignores the first load of a URL the key left and came back to", () => {
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const loader = createLoader({ onSettled });
    loader.setUrls(withoutBack);
    loader.setUrls({ front: "/c/front.webp" });
    loader.setUrls(withoutBack);
    const [first, , latest] = pendingLoads;
    if (!first || !latest) throw new Error("Expected three loads in flight");

    first.fail();
    expect(onSettled).not.toHaveBeenCalled();

    latest.succeed();
    expect(onSettled).toHaveBeenCalledOnce();
    expect(onSettled).toHaveBeenCalledWith([]);
  });
});

describe("ArtworkLoader settled", () => {
  it("is unsettled before any URLs are set", () => {
    expect(createLoader().settled).toBe(false);
  });

  it("is settled once a set that requests nothing has run", () => {
    const loader = createLoader();
    loader.setUrls({});
    expect(loader.settled).toBe(true);
  });

  it("is unsettled while a load is in flight, and settled once it fails", () => {
    const loader = createLoader();
    loader.setUrls(withoutBack);
    expect(loader.settled).toBe(false);

    settle({ url: "/b/front.webp", outcome: "fail" });
    expect(loader.settled).toBe(true);
  });
});

describe("ArtworkLoader textures", () => {
  it("hands over a loaded texture and keeps it until the URL changes", () => {
    const onTexture = vi.fn();
    const loader = createLoader({ onTexture });
    loader.setUrls(withoutBack);
    expect(onTexture).toHaveBeenCalledWith({ artwork: "front", texture: null });

    settle({ url: "/b/front.webp", outcome: "succeed" });
    const { texture } = pendingLoad("/b/front.webp");
    expect(onTexture).toHaveBeenLastCalledWith({ artwork: "front", texture });
    expect(loader.texture("front")).toBe(texture);
    expect(loader.texture("back")).toBeNull();

    const dispose = vi.spyOn(texture, "dispose");
    loader.setUrls({ front: "/c/front.webp" });
    expect(dispose).toHaveBeenCalled();
    expect(loader.texture("front")).toBeNull();
    expect(onTexture).toHaveBeenLastCalledWith({
      artwork: "front",
      texture: null,
    });
  });

  it("disposes the first load of a URL the key came back to, and keeps the latest", () => {
    const onTexture = vi.fn();
    const loader = createLoader({ onTexture });
    loader.setUrls(withoutBack);
    loader.setUrls({ front: "/c/front.webp" });
    loader.setUrls(withoutBack);
    const [first, , latest] = pendingLoads;
    if (!first || !latest) throw new Error("Expected three loads in flight");
    const firstDispose = vi.spyOn(first.texture, "dispose");
    const latestDispose = vi.spyOn(latest.texture, "dispose");
    onTexture.mockClear();

    first.succeed();
    expect(firstDispose).toHaveBeenCalled();
    expect(onTexture).not.toHaveBeenCalled();
    expect(loader.texture("front")).toBeNull();

    latest.succeed();
    expect(loader.texture("front")).toBe(latest.texture);
    expect(latestDispose).not.toHaveBeenCalled();
  });

  it("disposes a load that arrives after the loader was disposed", () => {
    const onTexture = vi.fn();
    const loader = createLoader({ onTexture });
    loader.setUrls(withoutBack);
    onTexture.mockClear();
    loader.dispose();

    const { texture } = pendingLoad("/b/front.webp");
    const dispose = vi.spyOn(texture, "dispose");
    settle({ url: "/b/front.webp", outcome: "succeed" });

    expect(dispose).toHaveBeenCalled();
    expect(onTexture).not.toHaveBeenCalled();
  });
});

describe("imageAspect", () => {
  function textureOf({
    width,
    height,
  }: {
    width: number;
    height: number;
  }): Texture<HTMLImageElement> {
    const image = document.createElement("img");
    Object.defineProperty(image, "naturalWidth", { value: width });
    Object.defineProperty(image, "naturalHeight", { value: height });
    return new Texture(image);
  }

  it("divides the natural width by the natural height", () => {
    expect(imageAspect(textureOf({ width: 1417, height: 1200 }))).toBeCloseTo(
      1417 / 1200
    );
  });

  it("falls back to square before the image has a size", () => {
    expect(imageAspect(textureOf({ width: 0, height: 0 }))).toBe(1);
  });

  it("falls back to square for an image with no width", () => {
    expect(imageAspect(textureOf({ width: 0, height: 1200 }))).toBe(1);
  });

  it("falls back to square for an image with no height", () => {
    expect(imageAspect(textureOf({ width: 1417, height: 0 }))).toBe(1);
  });

  it("reads a drawn canvas by its pixel size", () => {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 1024;
    expect(imageAspect(new Texture(canvas))).toBeCloseTo(0.75);
  });
});

describe("ArtworkLoader uploads", () => {
  it("counts a loaded image as in flight until it is uploaded", () => {
    const uploads: TextureUpload[] = [];
    const onSettled = vi.fn<(failed: Artwork[]) => void>();
    const onTexture = vi.fn();
    const loader = createLoader({
      onSettled,
      onTexture,
      upload: (upload) => uploads.push(upload),
    });
    loader.setUrls(withoutBack);
    onTexture.mockClear();
    settle({ url: "/b/front.webp", outcome: "succeed" });
    expect(loader.settled).toBe(false);
    expect(onTexture).not.toHaveBeenCalled();

    uploads[0]?.onUploaded();
    expect(onTexture).toHaveBeenCalledOnce();
    expect(onSettled).toHaveBeenCalledWith([]);
  });

  it("wants no upload, and frees the image, once its URL has changed", () => {
    const uploads: TextureUpload[] = [];
    const loader = createLoader({ upload: (upload) => uploads.push(upload) });
    loader.setUrls(withBack);
    settle({ url: "/a/front.webp", outcome: "succeed" });
    const dispose = vi.spyOn(pendingLoad("/a/front.webp").texture, "dispose");
    loader.setUrls(withoutBack);

    expect(uploads[0]?.isWanted()).toBe(false);
    uploads[0]?.onUploaded();
    expect(dispose).toHaveBeenCalledOnce();
    expect(loader.texture("front")).toBeNull();
  });
});
