/** A game as a link to its page names it. */
export interface LinkedGame {
  name: string;
  year: number | null;
}

/**
 * The attributes a link to a game carries: its name and year, for the status line and the
 * skeleton's title, which show before the game's own page has come.
 */
export function gameLinkAttributes({ name, year }: LinkedGame): {
  "data-game-name": string;
  "data-game-year": number | undefined;
} {
  return { "data-game-name": name, "data-game-year": year ?? undefined };
}

/** The game's name on a link, or null where it carries none. */
export function gameNameOf(link: HTMLElement): string | null {
  const name = link.dataset.gameName;

  return name === undefined || name === "" ? null : name;
}

/**
 * The title a game's page will show, as far as it is known before the page comes: from any link to
 * it in the document, the page being left included, or else from the address, whose slug has the
 * name's letters and digits, with a year's room after it. Null where neither tells.
 */
export function expectedGameTitle(pathname: string): string | null {
  for (const link of document.querySelectorAll<HTMLAnchorElement>(
    "a[data-game-name]"
  )) {
    const name = gameNameOf(link);
    if (name !== null && link.pathname === pathname) {
      const year = link.dataset.gameYear;
      return year === undefined ? name : `${name} (${year})`;
    }
  }
  const slug = /\/g\/\d+-([^/]+)$/.exec(pathname)?.[1];

  return slug === undefined ? null : titleFromSlug(slug);
}

/** `catan-cities-knights` as `Catan Cities Knights (0000)`. */
function titleFromSlug(slug: string): string {
  const words = slug
    .split("-")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1));

  return `${words.join(" ")} (0000)`;
}

/**
 * Fills the element before the script with the title the address tells (`expectedGameTitle`), as
 * the browser reads the page, so a direct visit's first paint already has the title's lines.
 */
export const SLUG_TITLE_SCRIPT = `(function(script){
var match=/\\/g\\/\\d+-([^/]+)$/.exec(location.pathname);
if(match)script.previousElementSibling.textContent=match[1].split("-").map(function(word){return word.charAt(0).toUpperCase()+word.slice(1)}).join(" ")+" (0000)";
})(document.currentScript)`;
