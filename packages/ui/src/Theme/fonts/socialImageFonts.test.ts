import { readFile } from "node:fs/promises";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("node:fs/promises", async (importOriginal) => {
  const original = await importOriginal<typeof import("node:fs/promises")>();
  return { ...original, readFile: vi.fn(original.readFile) };
});

describe("loadSocialImageFonts", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("reads Comfortaa 700 and Ubuntu 400, Latin before Latin Extended", async () => {
    const { loadSocialImageFonts } = await import("./socialImageFonts");
    const fonts = await loadSocialImageFonts();

    expect(fonts.map((font) => [font.name, font.weight])).toEqual([
      ["Comfortaa", 700],
      ["Comfortaa", 700],
      ["Ubuntu", 400],
      ["Ubuntu", 400],
    ]);
    for (const font of fonts) {
      expect(font.data.subarray(0, 4).toString("latin1")).toBe("wOFF");
    }
  });

  it("reads the files again after a failed read", async () => {
    vi.mocked(readFile).mockRejectedValueOnce(new Error("disk"));
    const { loadSocialImageFonts } = await import("./socialImageFonts");

    await expect(loadSocialImageFonts()).rejects.toThrow("disk");
    await expect(loadSocialImageFonts()).resolves.toHaveLength(4);
  });
});
