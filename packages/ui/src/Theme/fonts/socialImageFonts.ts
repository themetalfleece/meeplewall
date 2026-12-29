import { readFile } from "node:fs/promises";

/** One face as `next/og`'s `ImageResponse` takes it in its `fonts` option. */
export interface SocialImageFont {
  name: "Comfortaa" | "Ubuntu";
  data: Buffer;
  weight: 400 | 700;
  style: "normal";
}

/*
 * The social image renderer reads TTF, OTF and WOFF but not WOFF2, so these
 * are Fontsource's WOFF files beside the WOFF2 ones `fonts.ts` serves. The
 * Latin Extended face of each family follows its Latin one: the renderer
 * takes a letter missing from the first face from the next that has it.
 * `new URL(..., import.meta.url)` lets the bundler copy each file into the
 * server output.
 */
const FACES = [
  {
    name: "Comfortaa",
    weight: 700,
    url: new URL(
      "../../../node_modules/@fontsource/comfortaa/files/comfortaa-latin-700-normal.woff",
      import.meta.url
    ),
  },
  {
    name: "Comfortaa",
    weight: 700,
    url: new URL(
      "../../../node_modules/@fontsource/comfortaa/files/comfortaa-latin-ext-700-normal.woff",
      import.meta.url
    ),
  },
  {
    name: "Ubuntu",
    weight: 400,
    url: new URL(
      "../../../node_modules/@fontsource/ubuntu/files/ubuntu-latin-400-normal.woff",
      import.meta.url
    ),
  },
  {
    name: "Ubuntu",
    weight: 400,
    url: new URL(
      "../../../node_modules/@fontsource/ubuntu/files/ubuntu-latin-ext-400-normal.woff",
      import.meta.url
    ),
  },
] as const;

let loaded: Promise<SocialImageFont[]> | null = null;

/**
 * The brand faces for a social image: Comfortaa 700 for its title, Ubuntu 400 for the rest.
 * Read from disk once per server process; a failed read is tried again on the next call.
 */
export function loadSocialImageFonts(): Promise<SocialImageFont[]> {
  if (loaded === null) {
    loaded = Promise.all(
      FACES.map(async (face) => ({
        name: face.name,
        // The bundler cannot tell which file a variable names, so without the comment it copies the
        // whole app into the server output. The `new URL` calls above already name each file.
        data: await readFile(/* turbopackIgnore: true */ face.url),
        weight: face.weight,
        style: "normal" as const,
      }))
    ).catch((error: unknown) => {
      // A failed read is retried by the next image instead of failing every later one.
      loaded = null;
      throw error;
    });
  }

  return loaded;
}
