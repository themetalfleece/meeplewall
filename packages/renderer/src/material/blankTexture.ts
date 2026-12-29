import { DataTexture, RGBAFormat, SRGBColorSpace } from "three";

/** One white pixel, for a surface to show where it has no artwork. The caller frees it. */
export function createBlankTexture(): DataTexture {
  const blank = new DataTexture(
    new Uint8Array([255, 255, 255, 255]),
    1,
    1,
    RGBAFormat
  );
  blank.colorSpace = SRGBColorSpace;
  blank.needsUpdate = true;
  return blank;
}
