/** What else a visit, a chat app or a search engine sets off. */
import type { FlowGroup } from "yagram";

export const AROUND_THE_SITE_FLOWS: FlowGroup = {
  title: "Around the site",
  flows: [
    {
      id: "look-around",
      title: "A user looks around the site",
      startedBy: "A user, on the home page",
      tells: { routes: ["/", "/u/[uId]", "/about", "/privacy"] },
      steps: [
        {
          text: "Below the field, the home page lists collections the site owner picked. The user presses one, and it opens as their own would.",
          signals: ["request", "saved data", "page"],
          proof: [
            {
              file: "apps/web/src/components/CuratedCollections/CuratedCollections.component.tsx",
              from: "export function CuratedCollections({",
            },
          ],
        },
        {
          text: "The name of the site is at the top of the pages, and leads back to the home page.",
          signals: ["request", "page"],
          proof: [
            {
              file: "apps/web/src/components/SiteHeader/SiteHeader.component.tsx",
              from: "export function SiteHeader()",
            },
          ],
        },
        {
          text: "At the bottom of the pages, “About” says what Meeplewall is. “Privacy” says who runs it, what is kept about people, and for how long.",
          signals: ["request", "page"],
          proof: [
            {
              file: "apps/web/src/components/SiteFooter/SiteFooter.component.tsx",
              from: "<nav className={styles.links}",
            },
            {
              file: "apps/web/src/app/privacy/page.tsx",
              from: "<h2>How long it is kept</h2>",
            },
          ],
        },
        {
          text: "“Source code” opens the code of the site on GitHub. The BoardGameGeek logo opens the site that the games come from.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/components/SiteFooter/SiteFooter.component.tsx",
              from: "export function SiteFooter()",
            },
          ],
        },
      ],
      cases: [
        {
          id: "not-found",
          when: "The user types an address that leads nowhere",
          after: 0,
          steps: [
            {
              text: "The page says “Not found” and links to the home page.",
              signals: ["request", "page"],
              proof: [
                {
                  file: "apps/web/src/app/not-found.tsx",
                  from: "export default function NotFound()",
                },
              ],
            },
          ],
        },
        {
          id: "keyboard",
          when: "The user moves through the page with the keyboard",
          after: 0,
          steps: [
            {
              text: "The first press of Tab shows a link that skips the top of the page. On a collection it leads to the games, with a game open to its title, and on other pages to the content.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/SkipLink/SkipLink.data.ts",
                  from: "export function skipTargetOf(",
                },
              ],
            },
          ],
        },
        {
          id: "write",
          when: "The user has a question, or owns a game or artwork shown here and wants it removed",
          after: 3,
          steps: [
            {
              text: "The About and Privacy pages have an email address. The site owner reads the message and answers it by hand.",
              boxes: ["browser", "owner"],
              proof: [
                {
                  file: "apps/web/src/lib/navigation/external-links.ts",
                  from: "export const LEGAL_EMAIL",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "share",
      title: "A user shares their collection in a chat",
      startedBy: "A user, who presses “Copy link” on their collection",
      tells: {
        routes: [
          "/u/[uId]",
          "/collection/user/[uId]",
          "/profile/[uId]/[[...section]]",
          "/user/[uId]/[[...section]]",
        ],
      },
      steps: [
        {
          text: "The browser copies the address of the collection, and the user pastes it. The chat app asks the website for that page, to show a preview under the link.",
          boxes: ["browser", "website"],
          proof: [
            {
              file: "apps/web/src/components/CollectionBrowser/CollectionBrowser.hooks.ts",
              from: "export function useCopyLink(",
            },
          ],
        },
        {
          text: "The website answers with the collection's title and a picture. It gets some of the covers from BoardGameGeek and makes the picture from them. The number of games is written on the picture.",
          boxes: ["bgg"],
          signals: ["saved data", "page"],
          proof: [
            {
              file: "apps/web/src/components/OgImage/OgImage.data.ts",
              from: "export function collectionOgText({",
            },
            {
              file: "apps/web/src/lib/collection/collections.ts",
              from: "export async function loadCollectionSummary({",
            },
          ],
        },
        {
          text: "The user's friends see the preview and open the link. No account is needed.",
          signals: ["request", "page"],
          proof: [
            {
              file: "apps/web/src/lib/collection/collections.ts",
              from: "export async function loadCollectionPage({",
            },
          ],
        },
      ],
      cases: [
        {
          id: "copy-refused",
          when: "The browser doesn't let the page copy",
          after: 0,
          steps: [
            {
              text: "A small window shows the link, and the user copies it from there.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/CollectionBrowser/CollectionBrowser.hooks.ts",
                  from: "export function useCopyLink(",
                },
              ],
            },
          ],
        },
        {
          id: "with-choices",
          when: "The user wants their friends to see only the games they picked out",
          after: 0,
          steps: [
            {
              text: "“Copy link” leaves the shelves and the filters out. The address at the top of the browser has them, so the user copies that one instead.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/CollectionBrowser/CollectionBrowser.component.tsx",
                  from: "<CopyLink path=",
                },
                {
                  file: "apps/web/src/components/CollectionBrowser/CollectionBrowser.data.ts",
                  from: "export function collectionAddress({",
                },
              ],
            },
          ],
        },
        {
          id: "bgg-link",
          when: "The user starts from the address of their collection or profile on BoardGameGeek",
          after: 0,
          steps: [
            {
              text: "In the address of that page on BoardGameGeek, the user changes “boardgamegeek” to “meeplewall” and leaves the rest.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/app/collection/user/[uId]/route.ts",
                  from: "export async function GET(",
                },
              ],
            },
            {
              text: "The website knows that form of address and sends the browser on to the user's collection.",
              signals: ["request", "page"],
              proof: [
                {
                  file: "apps/web/src/app/collection/user/[uId]/route.ts",
                  from: "export async function GET(",
                },
              ],
            },
          ],
        },
        {
          id: "not-saved",
          when: "Nobody has opened the shared collection yet",
          after: 1,
          steps: [
            {
              text: "The preview shows only the name. A chat app has no pass from the bot check, so it can't start a fetch.",
              signals: ["saved data", "page"],
              proof: [
                {
                  file: "apps/web/src/components/OgImage/OgImage.data.ts",
                  from: "export function collectionOgText({",
                },
                {
                  file: "apps/web/src/lib/sync/visitor-start.ts",
                  from: "async function startVerified({",
                },
              ],
            },
            {
              text: "The first friend who opens the link starts it, once the bot check has given the browser a pass.",
              signals: ["request", "pass", "pass check", "new job"],
              proof: [
                {
                  file: "apps/web/src/components/SyncWatcher/SyncWatcher.hooks.ts",
                  from: "export function useSyncOnVisit({",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "search-engine",
      title: "A search engine reads the site",
      startedBy: "A search engine's robot, the program that reads pages for it",
      tells: {
        routes: [
          "/robots.txt",
          "/sitemap.xml",
          "/sitemaps/pages.xml",
          "/sitemaps/games/[page]",
        ],
      },
      steps: [
        {
          text: "The robot reads the site's rules for robots. It may read every saved page, but it gets no pass, so it can't start a fetch. The rules also say where the list of pages is.",
          boxes: ["website"],
          proof: [
            {
              file: "apps/web/src/app/robots.ts",
              from: "export default function robots()",
            },
            {
              file: "apps/web/src/components/GameFetch/GameFetch.hooks.ts",
              from: "if (isCrawler(navigator.userAgent)) {",
            },
          ],
        },
        {
          text: "It asks for that list. The website puts it together from the database: every saved game, and the collections on the home page that have games to show.",
          boxes: ["website", "database"],
          proof: [
            {
              file: "apps/web/src/lib/seo/sitemap-reads.ts",
              from: "export async function loadSitemapGames(",
            },
            {
              file: "apps/web/src/lib/seo/sitemap-reads.ts",
              from: "export async function loadSitemapCollections()",
            },
          ],
        },
        {
          text: "The robot reads those pages, as they are saved.",
          boxes: ["website", "database"],
          proof: [
            {
              file: "apps/web/src/lib/game/games.ts",
              from: "export async function loadGame({",
            },
            {
              file: "apps/web/src/lib/collection/collections.ts",
              from: "export async function loadCollectionPage({",
            },
          ],
        },
        {
          text: "People can now find a game through a search. A collection that isn't on the list can turn up too, if another page links to it.",
          boxes: ["website"],
          proof: [
            {
              file: "apps/web/src/lib/collection/collection-metadata.ts",
              from: "export async function collectionMetadata({",
            },
          ],
        },
      ],
      cases: [],
    },
    {
      id: "install",
      title: "A user puts Meeplewall on their phone",
      startedBy: "A user, on any page",
      tells: { routes: ["/", "/manifest.webmanifest", "/offline"] },
      steps: [
        {
          text: "While the user reads a page, their browser saves a copy of the home page for when there is no connection.",
          signals: ["request", "page"],
          proof: [
            {
              file: "apps/web/public/sw.js",
              from: "async function cacheShell() {",
            },
            {
              file: "apps/web/src/components/ServiceWorkerRegistration/ServiceWorkerRegistration.hooks.ts",
              from: "export function useServiceWorkerRegistration()",
            },
          ],
        },
        {
          text: "If the browser can install sites, the page offers to install Meeplewall, and the user accepts. On an iPhone it explains how to do it from the share menu.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/components/InstallPrompt/InstallPrompt.data.ts",
              from: "export function installPromptView({",
            },
            {
              file: "apps/web/src/components/InstallPrompt/InstallPrompt.component.tsx",
              from: "export function InstallPrompt()",
            },
          ],
        },
        {
          text: "Meeplewall now has an icon on the user's home screen and opens like any other app.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/app/manifest.ts",
              from: "export default function manifest()",
            },
          ],
        },
      ],
      cases: [
        {
          id: "not-now",
          when: "The user doesn't want it",
          after: 1,
          steps: [
            {
              text: "They press “Not now”. The browser remembers it, and the offer doesn't come back.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/InstallPrompt/InstallPrompt.data.ts",
                  from: "export function rememberDismissal(",
                },
                {
                  file: "apps/web/src/components/InstallPrompt/InstallPrompt.data.ts",
                  from: "export function installPromptView({",
                },
              ],
            },
          ],
        },
        {
          id: "offline",
          when: "The user opens it without a connection",
          after: 3,
          steps: [
            {
              text: "The home page still opens, from the saved copy. A collection doesn't: the user sees a page that says they are offline.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/public/sw.js",
                  from: "async function navigateHome(event) {",
                },
                {
                  file: "apps/web/public/sw.js",
                  from: "async function navigateElsewhere(request) {",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "visit-counted",
      title: "A visit is counted",
      startedBy: "A user, by opening any page",
      steps: [
        {
          text: "Once the page is ready, the browser tells the analytics which address was opened. For a collection, that address holds the BoardGameGeek name.",
          signals: ["page view"],
          proof: [
            {
              file: "apps/web/src/components/Analytics/PageViewTracker.tracking.ts",
              from: "export function usePageViewTracking()",
            },
            {
              file: "apps/web/src/components/Analytics/UmamiScript.component.tsx",
              from: "export function UmamiScript({",
            },
          ],
        },
        {
          text: "Searches are left out, and so is the address of a page already known not to exist. A name or game the website has yet to look up is sent as the user typed it.",
          boxes: ["browser", "analytics"],
          proof: [
            {
              file: "apps/web/src/components/Analytics/PageViewTracker.tracking.ts",
              from: "function recordPageView(pathname: string)",
            },
          ],
        },
        {
          text: "The site owner later sees how many people opened each page.",
          boxes: ["analytics", "owner"],
        },
      ],
      cases: [
        {
          id: "do-not-track",
          when: "The user's browser asks not to be tracked",
          after: 0,
          steps: [
            {
              text: "Nothing is sent, and the visit isn't counted.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/Analytics/UmamiScript.component.tsx",
                  from: "data-do-not-track=",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "something-breaks",
      title: "Something breaks while a user is on a page",
      startedBy: "A mistake in our code",
      tells: { routes: ["/monitoring"] },
      steps: [
        {
          text: "Part of the page can't be shown. The user sees a message that says so, with a button to try again.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/components/ErrorPage/ErrorPage.component.tsx",
              from: "export function ErrorPage({",
            },
          ],
        },
        {
          text: "The browser writes a report of the error. It takes out the user's name and what they searched for, and sends the rest to the website.",
          signals: ["request"],
          proof: [
            {
              file: "packages/error-report/src/scrub.ts",
              from: "export function scrubEvent<",
            },
            {
              file: "apps/web/src/lib/errors/browser-error-sdk.ts",
              from: "export function browserSdkOptions({",
            },
          ],
        },
        {
          text: "The website passes it on to the error reports, a service of another company. The browser never contacts that company, so it doesn't learn the user's internet address.",
          signals: ["error"],
          proof: [
            {
              file: "apps/web/src/lib/errors/error-reporting.ts",
              from: "export async function forwardBrowserErrorReport(",
            },
          ],
        },
        {
          text: "The site owner reads there what broke and where in the code.",
          boxes: ["errorReports", "owner"],
        },
      ],
      cases: [
        {
          id: "on-the-server",
          when: "It breaks on the website's own server",
          after: 1,
          steps: [
            {
              text: "The website sends the report itself, again without the user's name.",
              signals: ["error"],
              proof: [
                {
                  file: "apps/web/src/instrumentation.ts",
                  from: "export const onRequestError",
                },
                {
                  file: "packages/error-report/src/scrub.ts",
                  from: "export function scrubEvent<",
                },
              ],
            },
          ],
        },
        {
          id: "in-a-worker",
          when: "It breaks in the sync worker or the image processor",
          after: 0,
          steps: [
            {
              text: "The program goes on with other jobs, and tries the failed one again a little later, a few times in all.",
              signals: ["sync job", "cover job"],
              proof: [
                {
                  file: "packages/collection-sync/src/sync/jobs.ts",
                  from: "export const COLLECTION_JOB = defineJob({",
                },
                {
                  file: "packages/jobs/src/image-job.ts",
                  from: "export const IMAGE_JOB = defineJob({",
                },
              ],
            },
            {
              text: "If the last try fails too, the program sends the report itself, again without names. The extra tries a cover gets at night send none.",
              signals: ["worker error", "cover error"],
              proof: [
                {
                  file: "packages/jobs/src/runner.ts",
                  from: "function toTaskList({",
                },
                {
                  file: "packages/error-report/src/scrub.ts",
                  from: "export function scrubEvent<",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};
