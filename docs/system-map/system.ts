/** The boxes of the running system and what moves between them. */
import type { Connection, SystemNode, Zone } from "yagram";

export const SYSTEM_NODES: Record<string, SystemNode> = {
  browser: {
    title: "User's browser",
    kind: "browser",
    box: { x: 16, y: 228, width: 160, height: 84 },
    summary: ["Shows the pages", "and draws the boxes"],
    details: [
      "Where a user sees Meeplewall. The browser draws the game boxes in 3D, and it does all the searching, sorting and filtering of a collection.",
      "On a device that is too slow for 3D, it shows flat covers instead.",
    ],
    technical: [
      "React 19, with three.js for the boxes, from `packages/renderer`.",
      "It listens for updates over server-sent events, and asks every so often when those don't get through.",
    ],
    proof: [
      {
        file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.data.ts",
        from: "export function resolveBoxView(",
      },
      {
        file: "apps/web/src/lib/live/status-poll.ts",
        from: "export function useStatusPoll<",
      },
    ],
  },
  website: {
    title: "Website",
    kind: "app",
    box: { x: 280, y: 228, width: 160, height: 84 },
    summary: ["Answers every visit", "from saved data"],
    details: [
      "The program behind meeplewall.com. It builds each page from what is in the database, and never asks BoardGameGeek for games. It loads covers from there for one thing: the preview picture of a shared link.",
      "When something is missing or old, it adds a job to the queue and lets the page know once the work is done.",
    ],
    technical: [
      "Next.js 16 with the App Router, in `apps/web`. It runs as a Node server in a container, on port 3000.",
      "Live updates go out as server-sent events, from `packages/live-updates`.",
    ],
    proof: [
      {
        file: "apps/web/src/lib/collection/collections.ts",
        from: "export async function loadCollectionPage({",
      },
      {
        file: "apps/web/src/lib/sync/visitor-start.ts",
        from: "export async function startForVisitor(",
      },
    ],
  },
  database: {
    title: "Database",
    kind: "database",
    box: { x: 544, y: 228, width: 160, height: 84 },
    summary: ["Collections and games", "{count:tables} tables"],
    details: [
      "Everything the site knows: collections, games, the sizes of their boxes and where each cover is kept. It is a Postgres database.",
      "It also passes word to the website when a fetch moves on or a cover is ready.",
    ],
    technical: [
      "Postgres 19, read and written through Drizzle.",
      "The tables, the migrations and the queries are in `packages/db`.",
      "Our code announces a fetch's progress or a finished cover with `NOTIFY`, and the website listens. A change made by hand is not announced.",
    ],
    proof: [
      {
        file: "packages/db/src/changes.ts",
        from: "export async function notifyCollectionChange(",
      },
      {
        file: "packages/db/src/changes.ts",
        from: "export async function listenForChanges({",
      },
    ],
  },
  queue: {
    title: "Job queue",
    kind: "queue",
    box: { x: 280, y: 388, width: 160, height: 84 },
    summary: ["Work that waits", "its turn"],
    details: [
      "A list of work to do, such as “fetch this collection”. It is kept in the same Postgres database as everything else, so waiting work survives a restart.",
      "What a user is waiting for goes first. Making covers and bringing old games up to date go last.",
    ],
    technical: [
      "graphile-worker, whose tables are in the same Postgres. The code is in `packages/jobs`.",
      "A job is added in the same transaction as the data it is about.",
      "A failed job is tried again, a set number of times.",
    ],
    proof: [
      { file: "packages/jobs/src/queue.ts", from: "export const JOB_PRIORITY" },
      {
        file: "packages/jobs/src/queue.ts",
        from: "export async function enqueueJob<",
      },
    ],
  },
  syncWorker: {
    title: "Sync worker",
    kind: "worker",
    box: { x: 544, y: 388, width: 160, height: 84 },
    summary: ["Fetches collections", "and games"],
    details: [
      "The only program that asks BoardGameGeek for lists of games and their details. It sends one question at a time, at most once every two seconds. A second copy of this program would only stand by. “Sync” means to bring our copy in line with BoardGameGeek's.",
      "It also deletes old data on a schedule, and tells the website which game pages to redraw.",
    ],
    technical: [
      "A Node program in a container, in `apps/sync-worker`. Its rules are in `packages/collection-sync`.",
      "It reads BoardGameGeek's XML API with the client in `packages/boardgamegeek`.",
      "Exactly one may run, since each one counts its own requests.",
    ],
    proof: [
      {
        file: "apps/sync-worker/src/main.ts",
        from: "const XMLAPI_REQUESTS_PER_SECOND",
      },
      {
        file: "apps/sync-worker/src/main.ts",
        from: "const SYNC_WORKER_LOCK_KEY",
      },
    ],
  },
  imageProcessor: {
    title: "Image processor",
    kind: "worker",
    box: { x: 280, y: 548, width: 160, height: 84 },
    summary: ["Makes the covers"],
    details: [
      "Turns each cover on BoardGameGeek into three sizes that load quickly, and picks the colours for the sides of the box.",
      "It is separate from the sync worker, so a slow picture never holds up a collection.",
    ],
    technical: [
      "A Node program in a container, in `apps/image-processor`. It resizes with Sharp, in `packages/image-pipeline`.",
      "It writes WebP files, one cover at a time, and then tells the website to redraw the game's page.",
    ],
    proof: [
      {
        file: "packages/image-pipeline/src/process-cover.ts",
        from: "export async function processCover({",
      },
      {
        file: "apps/image-processor/src/main.ts",
        from: "const IMAGE_JOB_CONCURRENCY = 1;",
      },
    ],
  },
  analytics: {
    title: "Analytics",
    kind: "app",
    box: { x: 280, y: 64, width: 160, height: 84 },
    summary: ["Counts page views"],
    details: [
      "Counts which pages are opened, without cookies, and notes the country, the page or site a user came from, and their browser, operating system, language, screen size and kind of device. To count the views of one visit together, it turns the internet address and the browser’s details into a code that can't be turned back. The address itself is not kept. It is a program called Umami, which the site owner runs, so no other company sees the numbers.",
      "A browser that asks not to be tracked is not counted.",
    ],
    technical: [
      "Umami, in a container of its own, with a database of its own in Postgres.",
      "The browser loads its script and reports each page to it. The code is in `apps/web/src/components/Analytics`.",
    ],
    proof: [
      {
        file: "apps/web/src/components/Analytics/UmamiScript.component.tsx",
        from: "export function UmamiScript({",
      },
    ],
  },
  bgg: {
    title: "BoardGameGeek",
    kind: "service",
    box: { x: 808, y: 388, width: 160, height: 84 },
    summary: ["Where people list", "their games"],
    details: [
      "A large site where board game fans list what they own and rate what they play. Every collection, game and cover on Meeplewall comes from there.",
      "It limits how often another site may ask it for data.",
    ],
    technical: [
      "Its XML API 2: `collection`, `user` and `thing`. Our requests carry a token that BoardGameGeek gave us.",
      "Only the sync worker calls the API. Covers are plain image files.",
    ],
    proof: [
      {
        file: "packages/boardgamegeek/src/endpoints/collection.ts",
        from: "async #fetchSubtype({",
      },
    ],
  },
  botCheck: {
    title: "Bot check",
    kind: "service",
    box: { x: 16, y: 64, width: 160, height: 84 },
    summary: ["Tells people", "from robots"],
    details: [
      "A service of Cloudflare, called Turnstile. It looks at the browser and gives it a pass. To check the pass, the website sends it back to Cloudflare, together with the user's internet address. Most people never see it.",
      "It loads only on a page that is about to fetch something.",
    ],
    technical: [
      "Cloudflare Turnstile. The website checks a pass with Cloudflare's `siteverify`, in `apps/web/src/lib/security/turnstile.ts`.",
    ],
    proof: [
      {
        file: "apps/web/src/lib/security/turnstile.ts",
        from: "export async function verifyTurnstileTokenWith(",
      },
      {
        file: "apps/web/src/components/Turnstile/Turnstile.data.ts",
        from: "export function requestTurnstileToken({",
      },
    ],
  },
  coverStorage: {
    title: "Cover storage",
    kind: "files",
    box: { x: 16, y: 548, width: 160, height: 84 },
    summary: ["Holds the finished", "covers"],
    details: [
      "Files on Cloudflare's storage, open to everyone. Browsers load the covers straight from there, which saves our server the work.",
      "Until an expansion's small picture is here, the browser loads it from BoardGameGeek.",
    ],
    technical: [
      "Cloudflare R2, over the S3 protocol, through `packages/storage`.",
      "On a developer's computer it is MinIO.",
    ],
    proof: [
      { file: "packages/storage/src/storage.ts", from: "async putObject({" },
      {
        file: "packages/storage/src/public-url.ts",
        from: "export function publicObjectUrl({",
      },
      {
        file: "apps/web/src/lib/game/game-view.ts",
        from: "export function resolveGameImages(",
      },
    ],
  },
  errorReports: {
    title: "Error reports",
    kind: "service",
    box: { x: 808, y: 548, width: 160, height: 84 },
    summary: ["Collects what broke"],
    details: [
      "A service called Sentry, which gathers errors from the browser, the website, the sync worker and the image processor.",
      "The user's BoardGameGeek name, internet address and searches are left out. The kind of page, the place in the code and the warnings logged just before stay in.",
    ],
    technical: [
      "Sentry. The browser sends its reports to `/monitoring` on our own website, which passes them on.",
      "`packages/error-report` takes the personal parts out.",
    ],
    proof: [
      {
        file: "packages/error-report/src/scrub.ts",
        from: "export function scrubEvent<",
      },
      {
        file: "apps/web/src/lib/errors/error-reporting.ts",
        from: "export async function forwardBrowserErrorReport(",
      },
    ],
  },
  owner: {
    title: "Site owner",
    kind: "person",
    box: { x: 808, y: 228, width: 160, height: 84 },
    summary: ["The person who", "runs Meeplewall"],
    details: [
      "Releases new versions, corrects the odd box, picks the collections on the home page and removes a collection when its owner asks.",
      "There is no admin page. Corrections are made in the database directly.",
    ],
    proof: [
      {
        file: "docs/ops/box-corrections.md",
        from: "A value whose source is `'manual'`",
      },
      { file: "docs/ops/removal.md", from: "## Running it" },
    ],
  },
};

export const CONNECTIONS: Connection[] = [
  {
    signal: "request",
    from: "browser",
    to: "website",
    path: "M176 242 H276",
    label: { text: "asks", x: 226, y: 232 },
  },
  {
    signal: "page",
    from: "website",
    to: "browser",
    path: "M280 270 H180",
    label: { text: "pages", x: 226, y: 260 },
  },
  {
    signal: "live update",
    from: "website",
    to: "browser",
    path: "M280 298 H180",
    label: { text: "live updates", x: 226, y: 288 },
  },
  {
    signal: "pass",
    from: "botCheck",
    to: "browser",
    path: "M60 148 V224",
    label: { text: "a pass", x: 68, y: 192, align: "start" },
  },
  {
    signal: "pass check",
    from: "website",
    to: "botCheck",
    path: "M380 228 V176 H120 V152",
    label: { text: "is the pass real?", x: 200, y: 170 },
    proof: [
      {
        file: "apps/web/src/lib/security/turnstile.ts",
        from: "export async function verifyTurnstileTokenWith(",
      },
    ],
  },
  {
    signal: "saved data",
    from: "database",
    to: "website",
    path: "M544 248 H444",
    label: { text: "saved data", x: 496, y: 238, isOnTint: true },
  },
  {
    signal: "change",
    from: "database",
    to: "website",
    path: "M544 284 H444",
    label: { text: "what changed", x: 496, y: 274, isOnTint: true },
  },
  {
    signal: "new job",
    from: "website",
    to: "queue",
    path: "M360 312 V384",
    label: { text: "new job", x: 368, y: 354, align: "start", isOnTint: true },
  },
  {
    signal: "sync job",
    from: "queue",
    to: "syncWorker",
    path: "M440 430 H540",
    label: { text: "next job", x: 476, y: 420, isOnTint: true },
  },
  {
    signal: "new cover job",
    from: "syncWorker",
    to: "queue",
    path: "M544 456 H444",
    label: { text: "cover jobs", x: 479, y: 448, isOnTint: true },
  },
  {
    signal: "game data",
    from: "bgg",
    to: "syncWorker",
    path: "M808 408 H708",
    label: { text: "games", x: 768, y: 398 },
  },
  {
    signal: "games",
    from: "syncWorker",
    to: "database",
    path: "M632 388 V316",
    label: {
      text: "writes",
      x: 640,
      y: 358,
      align: "start",
      isOnTint: true,
    },
  },
  {
    signal: "cover job",
    from: "queue",
    to: "imageProcessor",
    path: "M360 472 V544",
    label: {
      text: "next cover",
      x: 320,
      y: 514,
      isOnTint: true,
    },
  },
  {
    signal: "original cover",
    from: "bgg",
    to: "imageProcessor",
    path: "M808 452 H776 V568 H444",
    label: { text: "original cover", x: 600, y: 558, isOnTint: true },
  },
  {
    signal: "finished cover",
    from: "imageProcessor",
    to: "coverStorage",
    path: "M280 590 H180",
    label: { text: "new cover", x: 218, y: 580 },
  },
  {
    signal: "cover record",
    from: "imageProcessor",
    to: "database",
    path: "M420 548 V508 H516 V350 H570 V316",
    label: {
      text: "size and colours",
      x: 528,
      y: 512,
      align: "start",
      isOnTint: true,
    },
    proof: [
      {
        file: "packages/db/src/repositories/image-assets.ts",
        from: "export async function saveImageAssets(",
      },
    ],
  },
  {
    signal: "cover",
    from: "coverStorage",
    to: "browser",
    path: "M96 548 V316",
    label: { text: "covers", x: 104, y: 436, align: "start" },
  },
  {
    signal: "page view",
    from: "browser",
    to: "analytics",
    path: "M150 228 V204 H340 V152",
    label: { text: "page view", x: 206, y: 198 },
    isLater: true,
  },
  {
    signal: "error",
    from: "website",
    to: "errorReports",
    path: "M300 312 V352 H266 V680 H888 V636",
    label: { text: "errors", x: 600, y: 674 },
    isLater: true,
  },
  {
    signal: "worker error",
    from: "syncWorker",
    to: "errorReports",
    path: "M680 472 V516 H850 V544",
    label: { text: "errors", x: 812, y: 510 },
    isLater: true,
  },
  {
    signal: "cover error",
    from: "imageProcessor",
    to: "errorReports",
    path: "M440 606 H804",
    label: { text: "errors", x: 600, y: 596, isOnTint: true },
    isLater: true,
  },
  {
    signal: "release",
    from: "owner",
    to: "website",
    path: "M888 228 V192 H410 V224",
    label: { text: "new version", x: 620, y: 186, isOnTint: true },
    isLater: true,
  },
  {
    signal: "correction",
    from: "owner",
    to: "database",
    path: "M808 270 H708",
    label: { text: "changes", x: 766, y: 260 },
    isLater: true,
  },
];

export const ZONES: Zone[] = [
  {
    title: "What we run ourselves",
    box: { x: 256, y: 8, width: 472, height: 648 },
  },
];

/** The drawing's size, in the units of the places above. */
export const DRAWING_SIZE = { width: 984, height: 700 };
