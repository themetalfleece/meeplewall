import { defineConfig } from "vitest/config";
import { yagram } from "yagram/vite";

export default defineConfig({
  oxc: { jsx: { runtime: "automatic" } },
  // The package ships the page as source, so Vite compiles it, and one React serves both.
  resolve: { dedupe: ["react", "react-dom"] },
  test: { server: { deps: { inline: ["yagram"] } } },
  plugins: [yagram({ folder: import.meta.dirname })],
});
