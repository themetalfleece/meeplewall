/** Finds the addresses the website answers, which Next.js takes from the folders of `app`. */
import type { Source } from "yagram";

const APP = "apps/web/src/app";
/** A page or a route handler, in its folder. */
const ROUTE_FILE = /^(.*)\/(?:page|route)\.tsx?$/;
/** The files that Next.js answers an address for by their names. */
const METADATA_FILE = /^(.*)\/(sitemap|robots|manifest)\.ts$/;
const METADATA_ADDRESSES = new Map([
  ["sitemap", "/sitemap.xml"],
  ["robots", "/robots.txt"],
  ["manifest", "/manifest.webmanifest"],
]);
/** What the page shows in place of a parameter's name. */
const PARAMETERS = new Map([
  ["uId", "a name"],
  ["gId", "a game"],
  ["page", "a number"],
]);

/** The address of a folder. One in parentheses only groups others. */
function addressOf(folder: string): string {
  return folder
    .split("/")
    .filter((segment) => !segment.startsWith("("))
    .join("/");
}

function routeOf(file: string): string | undefined {
  if (!file.startsWith(`${APP}/`)) {
    return;
  }
  const path = file.slice(APP.length);
  const folder = ROUTE_FILE.exec(path)?.[1];
  if (folder !== undefined) {
    return addressOf(folder) || "/";
  }
  const [, parent = "", name = ""] = METADATA_FILE.exec(path) ?? [];
  const address = METADATA_ADDRESSES.get(name);
  return address && `${addressOf(parent)}${address}`;
}

function labelOf(route: string): string {
  return route.replace(
    /\[([^\]]+)\]/g,
    (_, name: string) => PARAMETERS.get(name) ?? name
  );
}

export const ROUTES: Source = {
  find: ({ files, read }) =>
    files.flatMap((file) => {
      const name = routeOf(file);
      return name === undefined
        ? []
        : [{ name, label: labelOf(name), text: read(file) }];
    }),
};
