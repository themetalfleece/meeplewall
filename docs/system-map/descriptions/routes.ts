import type { CatalogGroup } from "yagram";

/** What each address of the website is for. */
export const ROUTE_GROUPS: CatalogGroup[] = [
  {
    title: "Pages",
    descriptions: {
      "/": "The home page, with the field for a BoardGameGeek name and a list of collections to look at.",
      "/u/[uId]": "One person's collection.",
      "/u/[uId]/g/[gId]": "A game, opened next to the collection it is in.",
      "/g/[gId]": "A game on its own.",
      "/collection/user/[uId]":
        "The same form of address as BoardGameGeek's. It leads to the collection.",
      "/profile/[uId]/[[...section]]":
        "The same form of address as a profile on BoardGameGeek, and any page under it. It leads to the collection.",
      "/user/[uId]/[[...section]]":
        "The older form of address of a profile on BoardGameGeek, and any page under it. It leads to the collection.",
      "/about": "What Meeplewall is and where its data comes from.",
      "/privacy": "What is stored, for how long, and how to have it removed.",
      "/offline":
        "What a user without a connection sees on any page but the home page.",
    },
  },
  {
    title: "Used by the open page",
    descriptions: {
      "/api/sync/[uId]":
        "Starts fetching a collection, and says how far it is.",
      "/api/sync/[uId]/events":
        "Stays connected and tells the page as games arrive.",
      "/api/refresh/[uId]": "The “Refresh from BGG” button.",
      "/api/game-fetch/[gId]":
        "Starts fetching one game, and says how far it is.",
      "/api/game-fetch/[gId]/events":
        "Stays connected and tells the page when the game is there.",
      "/api/cover/[gId]/events":
        "Stays connected and tells the page when the cover is ready.",
      "/api/view/[uId]":
        "Notes that a person looked at a collection today, so it is kept.",
      "/monitoring":
        "Passes error reports on, without the user's internet address.",
    },
  },
  {
    title: "For search engines and phones",
    descriptions: {
      "/robots.txt": "The rules for robots: all are welcome.",
      "/sitemap.xml":
        "Names the lists of pages below, for search engines to follow.",
      "/sitemaps/pages.xml":
        "The home page and the collections it links to, leaving out empty ones.",
      "/sitemaps/games/[page]": "Every saved game, 45,000 to a list.",
      "/manifest.webmanifest":
        "The name, icon and colours Meeplewall has as an app on a phone.",
    },
  },
  {
    title: "For running the site",
    descriptions: {
      "/healthz": "Says whether the website runs and reaches its database.",
      "/api/internal/revalidate":
        "Has a game's page redrawn. Only the workers and the site owner can use it.",
    },
  },
];
