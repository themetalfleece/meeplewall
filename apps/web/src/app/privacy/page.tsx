import type { Metadata } from "next";
import { LinkExternal } from "@meeplewall/ui/atoms/LinkExternal";
import { COLLECTION_VIEW_STORAGE_KEY } from "@/components/CollectionBrowser/CollectionBrowser.constants";
import {
  SPLIT_COOKIE,
  SPLIT_STORAGE_KEY,
} from "@/components/CollectionSplit/CollectionSplit.constants";
import { COLLECTION_3D_STORAGE_KEY } from "@/components/CollectionViews/CollectionViews.constants";
import { BOX_VIEW_STORAGE_KEY } from "@/components/GameBoxViewer/GameBoxViewer.constants";
import { DISMISSED_STORAGE_KEY } from "@/components/InstallPrompt/InstallPrompt.constants";
import { LegalPage } from "@/components/LegalPage/LegalPage.component";
import {
  BGG_OPERATOR,
  externalLinks,
  LEGAL_EMAIL,
} from "@/lib/navigation/external-links";
import { routes } from "@/lib/navigation/route-params";
import { pageMetadata } from "@/lib/next/metadata";

export const metadata: Metadata = {
  ...pageMetadata({
    title: "Privacy",
    description: "What Meeplewall stores, why, and how to have it removed.",
    canonical: routes.privacy(),
  }),
  // Only game pages and collections with games are indexed (docs/specs/README.md).
  robots: { index: false },
};

export default function PrivacyPage() {
  return (
    <LegalPage title="Privacy">
      <p>
        Meeplewall has no accounts, sets one cookie only once you move the
        divider beside a game, and shows no advertising. It counts page views
        with Umami, on Meeplewall&apos;s own server, and sends reports of errors
        to Sentry, both described below. The one script your browser loads from
        another company&apos;s servers is Cloudflare Turnstile, the bot check
        described below.
      </p>
      <p>
        If you close the prompt to install Meeplewall as an app, your browser
        remembers that in its local storage, under{" "}
        <code>{DISMISSED_STORAGE_KEY}</code>, so the prompt stays closed. It
        holds no personal data and never leaves your device.
      </p>
      <p>
        Whether a game&apos;s box shows in 3D or as a flat cover is remembered
        the same way, under <code>{BOX_VIEW_STORAGE_KEY}</code>: your own
        choice, or that this device looked too slow to draw 3D, so 3D is not
        tried again. It holds no personal data and never leaves your device.
      </p>
      <p>
        The collection view you last picked (the column, the grid or the spines)
        is remembered under <code>{COLLECTION_VIEW_STORAGE_KEY}</code>, so the
        next collection you open shows it. It holds no personal data and never
        leaves your device.
      </p>
      <p>
        Whether a collection&apos;s boxes show in 3D or as flat covers is
        remembered apart from the game page, under{" "}
        <code>{COLLECTION_3D_STORAGE_KEY}</code>: your own choice, or that this
        device looked too slow to draw them in 3D, so 3D is not tried again. It
        holds no personal data and never leaves your device.
      </p>
      <p>
        How wide a game shows beside a collection, once you move the divider
        between them, is remembered under <code>{SPLIT_STORAGE_KEY}</code>, so
        the next game opens at that width. The same number is kept in a cookie,{" "}
        <code>{SPLIT_COOKIE.name}</code>, for a year, which your browser sends
        to Meeplewall alone so the page opens at that width before its scripts
        run. Both hold that number and nothing else, no personal data.
      </p>
      <p>
        Your browser also keeps an offline copy of the home page and the offline
        page, with the scripts and styles the site loads and the fonts and
        images those two pages use, so the home page opens without a connection.
        Collection and game pages are never kept. The copy holds no personal
        data beyond the BoardGameGeek usernames of the collections the home page
        lists, and never leaves your device. After the site is updated, the next
        time the home page loads drops the files the site no longer uses.
        Clearing this site&apos;s data in your browser&apos;s settings removes
        the copy.
      </p>

      <h2>What is stored</h2>
      <ul>
        <li>
          A BoardGameGeek username, once someone looks it up here, with when its
          collection was first and last fetched, and the day a browser last
          showed it.
        </li>
        <li>
          That user&apos;s public collection as BoardGameGeek shows it: the
          board games and expansions in it, every status each one carries
          (owned, previously owned, for trade, wanted in trade, want to play,
          want to buy, wishlist with its priority, and pre-ordered), and their
          rating for each.
        </li>
        <li>
          Public details of those games and expansions, such as credits, rank
          and the player count poll, with their links to related games, fetched
          from BoardGameGeek. Cover images are resized for display.
        </li>
        <li>
          A log of each time a collection was fetched: when, and whether it
          worked.
        </li>
      </ul>
      <p>
        All of it is already public on BoardGameGeek. It is kept so collection
        pages load quickly and BoardGameGeek is not asked for the same data on
        every visit. A collection is fetched again when someone views it after
        it is a day old, or when a visitor asks for a refresh.
      </p>

      <h2>How long it is kept</h2>
      <ul>
        <li>
          A collection nobody has viewed for 180 days is deleted, with its
          username. A view is recorded when a browser shows the collection page,
          at most once a day; search engines and other bots do not count.
        </li>
        <li>The log of fetches is deleted after 30 days.</li>
        <li>
          Game details and covers are kept, since every collection with that
          game shares them. They hold nothing about any user.
        </li>
      </ul>
      <p>
        The database is backed up, and each backup is deleted after 7 days. So
        whatever this page says is deleted from it can stay in a backup for up
        to 7 more days.
      </p>

      <h2>The bot check</h2>
      <p>
        Fetching a collection or a game asks BoardGameGeek for data, so it is
        only done for people. A page that starts a fetch from BGG loads
        Cloudflare Turnstile, which reads signals from your browser to tell a
        person from a bot; most visitors never see it. Other pages never load
        it. When you start a fetch, the server sends your IP address to
        Cloudflare with the check. Meeplewall stores neither. Cloudflare&apos;s{" "}
        <LinkExternal href={externalLinks.turnstilePrivacy}>
          Turnstile privacy policy
        </LinkExternal>{" "}
        covers what it does with them.
      </p>
      <p>
        To stop one visitor from filling the queue, Meeplewall counts how many
        new usernames each IP address asks for. It keeps a one-way keyed hash of
        the address, never the address itself, beside each username it asked
        for. They stop counting after one hour and are deleted within two.
      </p>
      <p>
        Game fetches are counted the same way: the same hash is kept beside each
        game an IP address asks Meeplewall to fetch, which records which games
        it asked for. Each counts for one hour, or for as long as its fetch
        still waits or runs, about 12 hours at worst, and is deleted within an
        hour after that.
      </p>
      <p>
        A page that waits for BoardGameGeek or for a cover keeps a connection
        open to hear when it is ready. While it is open, the server holds your
        IP address in memory to limit how many one address opens. It is never
        written down, and is forgotten when the connection closes.
      </p>

      <h2>Usernames BoardGameGeek does not know</h2>
      <p>
        When someone looks up a username BoardGameGeek does not know, the name
        alone is kept, so the page can say so without asking BoardGameGeek
        again. It stops counting after one hour and is deleted within two. A
        page view counted before BoardGameGeek answered is kept as long as any
        other.
      </p>

      <h2>Cover images</h2>
      <p>
        Cover images load from Meeplewall&apos;s image storage at Cloudflare.
        The small picture in a list of expansions loads from
        BoardGameGeek&apos;s image servers until it is stored there too. Either
        way, your browser sends your IP address to the server it loads from, as
        with any image on the web. Meeplewall does not store it.
      </p>

      <h2>Server logs</h2>
      <p>
        Like any website, the server and its hosting provider keep technical
        logs of requests, such as the page asked for and when, to keep the site
        running and fix errors. The logs of the process that fetches from
        BoardGameGeek name the usernames it fetches. The web server&apos;s logs
        name a username only when reading it from the database, or starting a
        fetch for it, fails, so the failure can be fixed. Logs are deleted after
        14 days.
      </p>

      <h2>Page views</h2>
      <p>
        Meeplewall counts page views with Umami, which it runs on its own
        server, so no other company receives them. Umami sets no cookie and
        stores nothing in your browser. For each page you open, it records:
      </p>
      <ul>
        <li>
          The page&apos;s path, never the search or filter in its address. A
          collection page&apos;s path names its BoardGameGeek username, which is
          public there. A page Meeplewall already knows does not exist is
          recorded under one fixed name, without the address you typed. When
          Meeplewall does not yet know whether a username or a game exists, or
          last asked too long ago, its page is counted before BoardGameGeek has
          answered, so the address you typed is recorded even if BoardGameGeek
          does not know it.
        </li>
        <li>
          The path of the page you came from on Meeplewall, or the address of
          another site that linked here, without anything after a question mark
          in it.
        </li>
        <li>
          Meeplewall&apos;s name as the page&apos;s title, never the page&apos;s
          own title.
        </li>
        <li>
          Your screen size and language, and the browser, operating system and
          kind of device your browser names.
        </li>
        <li>The country you visit from.</li>
        <li>
          A session id: a one-way hash of your IP address and your
          browser&apos;s details with a secret Umami changes at least once a
          month, so views from one visit can be counted together without telling
          who made them. Your IP address itself is never stored.
        </li>
      </ul>
      <p>
        Page views are kept for 12 months, then deleted. If your browser sends
        Do Not Track, no page view is counted.
      </p>

      <h2>Error reports</h2>
      <p>
        When something fails on Meeplewall&apos;s servers or in your browser, a
        report of the error goes to Sentry, run by Functional Software Inc.,
        which keeps it in its EU region. A report holds what failed and where in
        Meeplewall&apos;s code, and the kind of page it happened on; from your
        browser, also the page&apos;s address and the warnings logged just
        before. Every username, anything after a question mark in an address,
        and the values a failed database read was given are removed before it is
        sent. A report never holds your IP address, a cookie, or what your
        browser sent with a request. Your browser&apos;s reports go through
        Meeplewall&apos;s own server, so Sentry never receives your IP address.
        Sentry deletes reports after 30 days.
      </p>
      <p>
        Neither Umami nor Sentry runs until it is set up for the site; until
        then no page view is counted and no error is reported.
      </p>

      <h2>Sharing</h2>
      <p>
        Nothing is sold. Cloudflare sits in front of the whole site, so every
        request to Meeplewall passes through it, with your IP address.
        Cloudflare also runs the bot check and the image storage. Sentry
        receives the error reports described above. The server is hosted by
        Hetzner in Germany. Besides these, the only third party that receives
        anything about you is BoardGameGeek&apos;s image servers, through the
        small pictures that load from them. Page views stay on Meeplewall&apos;s
        own server. Data is fetched from BoardGameGeek, whose own{" "}
        <LinkExternal href={externalLinks.bggPrivacy}>
          privacy policy
        </LinkExternal>{" "}
        covers what you publish there.
      </p>

      <h2>Removing your data</h2>
      <p>
        To have a collection removed from Meeplewall, send a message on
        BoardGameGeek from that collection&apos;s account to{" "}
        <LinkExternal href={externalLinks.bggOperator}>
          {BGG_OPERATOR}
        </LinkExternal>
        , asking for it. The message shows the account is yours. If you can no
        longer use the account, email{" "}
        <a href={externalLinks.legalEmail}>{LEGAL_EMAIL}</a> with the
        BoardGameGeek username instead. The collection is deleted as soon as the
        request is handled, with the page views recorded of it and of its games,
        and the username is kept on a list of removed names for good, holding
        the name and the date, so it is never fetched again. If the collection
        was being fetched at that moment, the fetch stops and is deleted when it
        ends; if it fails instead, it is deleted within 8 days. Backups made
        before then still hold the collection until they are deleted, 7 days
        after each was made. Server logs that name the username are deleted
        within 14 days.
      </p>

      <h2>Your rights</h2>
      <p>
        Jason Athanasoglou runs Meeplewall and is responsible for the data
        described here (the controller, in the words of the GDPR). Write to{" "}
        <a href={externalLinks.legalEmail}>{LEGAL_EMAIL}</a>.
      </p>
      <p>
        Meeplewall holds this data on the ground of legitimate interests:
        showing collections their owners made public, keeping the site running
        and safe from abuse, and knowing which pages are used and what fails.
      </p>
      <p>
        You can ask for a copy of the data about you, have it corrected or
        deleted, ask for its use to be limited, and object to its use. An answer
        comes within a month. Data tied only to a hash of an IP address cannot
        be matched to you, so it cannot be looked up on request.
      </p>
      <p>
        You can also complain to the data protection authority of the country
        you live or work in. Cloudflare and BoardGameGeek may handle the data
        they receive outside the European Union, in the United States among
        other places.
      </p>
    </LegalPage>
  );
}
