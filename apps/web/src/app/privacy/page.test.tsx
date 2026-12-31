// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { beforeAll, describe, expect, it } from "vitest";
import PrivacyPage, { metadata } from "./page";

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

function readPage<Result>(read: (container: HTMLElement) => Result): Result {
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => root.render(<PrivacyPage />));
  const result = read(container);
  act(() => root.unmount());

  return result;
}

function pageText(): string {
  return readPage((container) =>
    container.textContent.replaceAll("\u00a0", "").replaceAll(/\s+/g, " ")
  );
}

function linkHref(name: string): string | null {
  return readPage((container) => {
    const link = Array.from(container.querySelectorAll("a")).find(
      (anchor) => anchor.textContent.trim() === name
    );

    return link === undefined ? null : link.getAttribute("href");
  });
}

describe("the /privacy page", () => {
  it("asks search engines not to index it", () => {
    expect(metadata.robots).toEqual({ index: false });
  });

  it("names the bot check: Cloudflare's script only on a page that starts a fetch, and the IP sent with a fetch", () => {
    const text = pageText();

    expect(text).toContain(
      "A page that starts a fetch from BGG loads Cloudflare Turnstile"
    );
    expect(text).toContain("Other pages never load it.");
    expect(text).not.toContain("Every page loads");
    expect(text).toContain(
      "the server sends your IP address to Cloudflare with the check. Meeplewall stores neither."
    );
  });

  it("says a game fetch also asks BGG, so it is behind the bot check too", () => {
    expect(pageText()).toContain(
      "Fetching a collection or a game asks BoardGameGeek for data, so it is only done for people"
    );
  });

  it("names the IP hash kept beside each game fetch, what it records and how long it is kept", () => {
    expect(pageText()).toContain(
      "Game fetches are counted the same way: the same hash is kept beside each game an IP address asks Meeplewall to fetch, which records which games it asked for. Each counts for one hour, or for as long as its fetch still waits or runs, about 12 hours at worst, and is deleted within an hour after that."
    );
  });

  it("names the IP address held in memory while a waiting page's connection is open", () => {
    expect(pageText()).toContain(
      "While it is open, the server holds your IP address in memory to limit how many one address opens. It is never written down, and is forgotten when the connection closes."
    );
  });

  it("names the IP hash, the not-found mark, the removal list and the view record, each with how long it is kept", () => {
    const text = pageText();

    expect(text).toContain("one-way keyed hash of the address");
    expect(text).toContain(
      "They stop counting after one hour and are deleted within two"
    );
    expect(text).toContain(
      "It stops counting after one hour and is deleted within two"
    );
    expect(text).toContain("on a list of removed names for good");
    expect(text).toContain("the day a browser last showed it");
    expect(text).toContain("nobody has viewed for 180 days is deleted");
    expect(text).toContain("The log of fetches is deleted after 30 days");
  });

  it("names the install prompt's local storage key, which holds no personal data", () => {
    expect(pageText()).toContain(
      "under meeplewall:install-prompt-dismissed, so the prompt stays closed. It holds no personal data"
    );
  });

  it("names the box view's local storage key and what it remembers, which holds no personal data", () => {
    expect(pageText()).toContain(
      "under meeplewall:box-view: your own choice, or that this device looked too slow to draw 3D, so 3D is not tried again. It holds no personal data"
    );
  });

  it("names the collection view's local storage key, which holds no personal data", () => {
    const text = pageText();

    expect(text).toContain(
      "is remembered under meeplewall:collection-view, so the next collection you open shows it"
    );
    expect(text).toContain(
      "so the next collection you open shows it. It holds no personal data and never leaves your device"
    );
  });

  it("names the collection views' 3D key, apart from the game page's, which holds no personal data", () => {
    const text = pageText();

    expect(text).toContain(
      "is remembered apart from the game page, under meeplewall:collection-3d: your own choice, or that this device looked too slow to draw them in 3D, so 3D is not tried again. It holds no personal data and never leaves your device"
    );
  });

  it("names the split's local storage key and its cookie, which hold no personal data", () => {
    expect(pageText()).toContain(
      "is remembered under meeplewall:split, so the next game opens at that width. The same number is kept in a cookie, meeplewall-split, for a year, which your browser sends to Meeplewall alone so the page opens at that width before its scripts run. Both hold that number and nothing else, no personal data"
    );
  });

  it("names the offline copy the service worker keeps, that it never leaves the device, and how to clear it", () => {
    const text = pageText();

    expect(text).toContain(
      "Your browser also keeps an offline copy of the home page and the offline page, with the scripts and styles the site loads and the fonts and images those two pages use, so the home page opens without a connection"
    );
    expect(text).toContain(
      "Collection and game pages are never kept. The copy holds no personal data beyond the BoardGameGeek usernames of the collections the home page lists, and never leaves your device"
    );
    expect(text).toContain(
      "After the site is updated, the next time the home page loads drops the files the site no longer uses. Clearing this site's data in your browser's settings removes the copy"
    );
  });

  it("says the split's cookie is the only one, set once the divider moves", () => {
    expect(pageText()).toContain(
      "sets one cookie only once you move the divider beside a game"
    );
  });

  it("says there are no accounts and no advertising, and that page views and error reports are described below", () => {
    const text = pageText();

    expect(text).toContain(
      "Meeplewall has no accounts, sets one cookie only once you move the divider beside a game, and shows no advertising"
    );
    expect(text).toContain(
      "It counts page views with Umami, on Meeplewall's own server, and sends reports of errors to Sentry, both described below"
    );
    expect(text).not.toContain("runs no analytics");
  });

  it("names Turnstile as the one script from another company's servers, linking Cloudflare's policy for it", () => {
    const text = pageText();

    expect(text).toContain(
      "The one script your browser loads from another company's servers is Cloudflare Turnstile, the bot check described below"
    );
    expect(text).not.toContain("The one third-party script");
    expect(linkHref("Turnstile privacy policy")).toBe(
      "https://www.cloudflare.com/turnstile-privacy-policy/"
    );
  });

  it("names Umami, run on Meeplewall's own server with no cookie and no storage, what a view records and how long it is kept", () => {
    const text = pageText();

    expect(text).toContain(
      "Meeplewall counts page views with Umami, which it runs on its own server, so no other company receives them. Umami sets no cookie and stores nothing in your browser"
    );
    expect(text).toContain(
      "The page's path, never the search or filter in its address. A collection page's path names its BoardGameGeek username, which is public there"
    );
    expect(text).toContain(
      "The path of the page you came from on Meeplewall, or the address of another site that linked here, without anything after a question mark in it"
    );
    expect(text).toContain(
      "Meeplewall's name as the page's title, never the page's own title"
    );
    expect(text).toContain(
      "Your screen size and language, and the browser, operating system and kind of device your browser names"
    );
    expect(text).toContain("The country you visit from");
    expect(text).toContain(
      "A session id: a one-way hash of your IP address and your browser's details with a secret Umami changes at least once a month, so views from one visit can be counted together without telling who made them. Your IP address itself is never stored"
    );
    expect(text).toContain("Page views are kept for 12 months, then deleted");
  });

  it("says when a page view carries the address typed, and that Do Not Track counts none", () => {
    const text = pageText();

    expect(text).toContain(
      "A page Meeplewall already knows does not exist is recorded under one fixed name, without the address you typed. When Meeplewall does not yet know whether a username or a game exists, or last asked too long ago, its page is counted before BoardGameGeek has answered, so the address you typed is recorded even if BoardGameGeek does not know it."
    );
    expect(text).toContain(
      "If your browser sends Do Not Track, no page view is counted"
    );
  });

  it("names Sentry, Functional Software Inc. in its EU region, what a report holds and leaves out, the way through Meeplewall's server, and 30 days", () => {
    const text = pageText();

    expect(text).toContain(
      "a report of the error goes to Sentry, run by Functional Software Inc., which keeps it in its EU region"
    );
    expect(text).toContain(
      "A report holds what failed and where in Meeplewall's code, and the kind of page it happened on; from your browser, also the page's address and the warnings logged just before"
    );
    expect(text).toContain(
      "Every username, anything after a question mark in an address, and the values a failed database read was given are removed before it is sent. A report never holds your IP address, a cookie, or what your browser sent with a request"
    );
    expect(text).toContain(
      "Your browser's reports go through Meeplewall's own server, so Sentry never receives your IP address"
    );
    expect(text).toContain("Sentry deletes reports after 30 days");
  });

  it("says Umami and Sentry run only once each is set up for the site", () => {
    expect(pageText()).toContain(
      "Neither Umami nor Sentry runs until it is set up for the site; until then no page view is counted and no error is reported"
    );
  });

  it("names covers from the image storage at Cloudflare and, for an expansion's small picture not stored there yet, from BGG's image servers, each receiving the IP address", () => {
    const text = pageText();

    expect(text).toContain(
      "Cover images load from Meeplewall's image storage at Cloudflare"
    );
    expect(text).toContain(
      "The small picture in a list of expansions loads from BoardGameGeek's image servers until it is stored there too"
    );
    expect(text).toContain(
      "your browser sends your IP address to the server it loads from, as with any image on the web. Meeplewall does not store it."
    );
  });

  it("says the web server's logs name a username when a database read or a sync request for it fails, beside the fetching process's", () => {
    const text = pageText();

    expect(text).toContain(
      "The logs of the process that fetches from BoardGameGeek name the usernames it fetches"
    );
    expect(text).toContain(
      "The web server's logs name a username only when reading it from the database, or starting a fetch for it, fails"
    );
    expect(text).toContain("Logs are deleted after 14 days");
  });

  it("names Cloudflare, in front of every request and for the bot check and the image storage, Sentry for error reports and BGG's image servers as the third parties, keeps page views on its own server, and sells nothing", () => {
    const text = pageText();

    expect(text).toContain("Nothing is sold");
    expect(text).toContain(
      "Cloudflare sits in front of the whole site, so every request to Meeplewall passes through it, with your IP address"
    );
    expect(text).toContain(
      "Cloudflare also runs the bot check and the image storage"
    );
    expect(text).toContain("Sentry receives the error reports described above");
    expect(text).toContain(
      "The server is hosted by Hetzner in Germany. Besides these, the only third party that receives anything about you is BoardGameGeek's image servers, through the small pictures that load from them. Page views stay on Meeplewall's own server"
    );
    expect(linkHref("privacy policy")).toBe(
      "https://boardgamegeek.com/privacy"
    );
  });

  it("names what is stored about a collection, that it is public on BGG, and when it is fetched again", () => {
    const text = pageText();

    expect(text).toContain(
      "A BoardGameGeek username, once someone looks it up here, with when its collection was first and last fetched"
    );
    expect(text).toContain(
      "That user's public collection as BoardGameGeek shows it"
    );
    expect(text).toContain("A log of each time a collection was fetched");
    expect(text).toContain("All of it is already public on BoardGameGeek");
    expect(text).toContain(
      "A collection is fetched again when someone views it after it is a day old, or when a visitor asks for a refresh"
    );
    expect(text).toContain("Game details and covers are kept");
  });

  it("says each database backup is deleted after 7 days, and keeps what was deleted, a removed collection included, until then", () => {
    const text = pageText();

    expect(text).toContain(
      "The database is backed up, and each backup is deleted after 7 days. So whatever this page says is deleted from it can stay in a backup for up to 7 more days."
    );
    expect(text).toContain(
      "Backups made before then still hold the collection until they are deleted, 7 days after each was made."
    );
  });

  it("tells a visitor how to have a collection removed, with the page views of it", () => {
    expect(pageText()).toContain(
      "To have a collection removed from Meeplewall, send a message on BoardGameGeek from that collection's account to themetalfleece, asking for it. The message shows the account is yours. If you can no longer use the account, email legal@meeplewall.com with the BoardGameGeek username instead."
    );
    expect(pageText()).toContain(
      "The collection is deleted as soon as the request is handled, with the page views recorded of it and of its games"
    );
    expect(pageText()).toContain(
      "if it fails instead, it is deleted within 8 days"
    );
  });

  it("names who is responsible, why the data is held, and a visitor's rights over it", () => {
    const text = pageText();

    expect(text).toContain(
      "Jason Athanasoglou runs Meeplewall and is responsible for the data described here"
    );
    expect(text).toContain("on the ground of legitimate interests");
    expect(text).toContain(
      "You can ask for a copy of the data about you, have it corrected or deleted, ask for its use to be limited, and object to its use"
    );
    expect(text).toContain("complain to the data protection authority");
  });
});
