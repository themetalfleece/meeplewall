import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { defineConfig, firefox } from "@playwright/test";
import type { E2eOptions } from "./e2e/browser";
import base, { COVERAGE_DATA_PROJECT } from "./playwright.config";

/**
 * Playwright's Firefox: the build this Playwright names, or the newest other one installed beside
 * it, which another Playwright install brought. Nothing is downloaded here.
 */
function firefoxPath(): string {
  const named = firefox.executablePath();
  if (existsSync(named)) {
    return named;
  }
  // `<browsers>/firefox-<build>/firefox/firefox`, or a longer path inside the build on macOS.
  const build = /^(.*)[/\\]firefox-\d+[/\\](.*)$/.exec(named);
  if (build === null) {
    return named;
  }
  const [, browsers = "", inside = ""] = build;
  const installed = (existsSync(browsers) ? readdirSync(browsers) : [])
    .filter((name) => /^firefox-\d+$/.test(name))
    .sort((first, second) =>
      first.localeCompare(second, "en", { numeric: true })
    )
    .map((name) => path.join(browsers, name, inside))
    .filter((executable) => existsSync(executable));

  return installed.at(-1) ?? named;
}

/**
 * The accessibility, keyboard and viewport suites in Firefox, the second engine the site supports:
 * `pnpm test:e2e:firefox`, on the same build and servers as `pnpm test:e2e`. With no Firefox of
 * Playwright's installed it fails, naming the command that installs one.
 */
export default defineConfig<E2eOptions>({
  ...base,
  projects: [
    // Talks to the database alone, so it opens no browser.
    COVERAGE_DATA_PROJECT,
    {
      name: "firefox",
      testMatch:
        /(coverage-(accessibility|keyboard|viewports)|close-scroll)\.e2e\.ts/,
      dependencies: [COVERAGE_DATA_PROJECT.name],
      fullyParallel: true,
      use: {
        browserName: "firefox",
        launchOptions: { executablePath: firefoxPath() },
      },
    },
  ],
});
