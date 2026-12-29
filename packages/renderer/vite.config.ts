import { fileURLToPath } from "node:url";
import { defineConfig, normalizePath } from "vite";

/**
 * A Comfortaa file from this package's own copy of the font, served by its file
 * path. The path is given forward slashes and a leading one, so a Windows drive
 * path (`C:/...`) is served as `/@fs/C:/...` as on any other system.
 */
function comfortaaUrl(subset: "latin" | "greek"): string {
  const path = normalizePath(
    fileURLToPath(
      new URL(
        `./node_modules/@fontsource/comfortaa/files/comfortaa-${subset}-700-normal.woff2`,
        import.meta.url
      )
    )
  );
  if (path.startsWith("/")) return `/@fs${path}`;

  return `/@fs/${path}`;
}

// `pnpm --filter @meeplewall/renderer dev` serves dev.html, one sample of every package shape.
// The title card samples draw in Comfortaa, which the harness registers from these URLs.
export default defineConfig({
  define: {
    __COMFORTAA_LATIN_URL__: JSON.stringify(comfortaaUrl("latin")),
    __COMFORTAA_GREEK_URL__: JSON.stringify(comfortaaUrl("greek")),
  },
  server: {
    open: "/dev.html",
  },
});
