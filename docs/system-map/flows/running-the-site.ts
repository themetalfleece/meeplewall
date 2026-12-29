/** What the clock and the site owner set off. */
import type { FlowGroup } from "yagram";

export const RUNNING_THE_SITE_FLOWS: FlowGroup = {
  title: "Running the site",
  flows: [
    {
      id: "nightly",
      title: "The site tidies up after itself",
      startedBy: "A schedule, every night and every hour",
      tells: { jobs: ["retention", "cleanup", "prune-jobs", "cover-sweep"] },
      steps: [
        {
          text: "Every night, the sync worker deletes each collection that nobody has opened for 180 days, and the name with it. If someone asks for it again, it is fetched anew.",
          signals: ["sync job", "games"],
          proof: [
            {
              file: "packages/collection-sync/src/maintenance/maintenance.ts",
              from: "export async function runRetention(",
            },
            {
              file: "packages/collection-sync/src/maintenance/maintenance.ts",
              from: "export const USER_RETENTION_SECONDS",
            },
          ],
        },
        {
          text: "It also clears its own records: the log of fetches after 30 days, and failed jobs after a week.",
          signals: ["games"],
          boxes: ["queue"],
          proof: [
            {
              file: "packages/collection-sync/src/maintenance/maintenance.ts",
              from: "export const SYNC_LOG_RETENTION_SECONDS",
            },
            {
              file: "packages/jobs/src/queue.ts",
              from: "export const SPENT_JOB_RETENTION_SECONDS",
            },
          ],
        },
        {
          text: "The image processor tries again to make the covers that failed before.",
          signals: ["cover job", "original cover"],
          proof: [
            {
              file: "packages/jobs/src/image-job.ts",
              from: "export function retryFailedImageJobs(",
            },
            {
              file: "apps/image-processor/src/main.ts",
              from: "const COVER_SWEEP_SCHEDULE",
            },
          ],
        },
        {
          text: "Every hour, the sync worker deletes what is only needed for an hour or so: names that don't exist, and its record of which internet connection asked for which new names.",
          signals: ["sync job", "games"],
          proof: [
            {
              file: "packages/collection-sync/src/maintenance/maintenance.ts",
              from: "export async function runCleanup(",
            },
            {
              file: "apps/sync-worker/src/main.ts",
              from: "const CLEANUP_SCHEDULE",
            },
          ],
        },
      ],
      cases: [
        {
          id: "still-opened",
          when: "Someone opened the collection in the last 180 days",
          after: 0,
          tells: { routes: ["/api/view/[uId]"] },
          steps: [
            {
              text: "When a person's browser shows a collection, the website notes the day. Robots don't count.",
              signals: ["request"],
              boxes: ["database"],
              proof: [
                {
                  file: "apps/web/src/app/api/view/[uId]/route.ts",
                  from: "export async function POST(",
                },
              ],
            },
            {
              text: "The 180 days start again from there, so the collection stays.",
              boxes: ["database"],
              proof: [
                {
                  file: "packages/db/src/repositories/users.ts",
                  from: "function isUnviewed(",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "release",
      title: "The site owner releases a new version",
      startedBy: "The site owner",
      tells: { routes: ["/healthz"] },
      steps: [
        {
          text: "The site owner stops the old sync worker and starts the new one first, because it prepares the database for the new version.",
          boxes: ["owner", "syncWorker", "database"],
          proof: [
            {
              file: "apps/sync-worker/src/main.ts",
              from: "await migrateDatabase(database);",
            },
            { file: "README.md", from: "Each health check answers 200 while" },
          ],
        },
        {
          text: "If the old one is still finishing its job, the new one waits for it. Only one of them ever takes jobs, so BoardGameGeek isn't asked twice as often.",
          boxes: ["syncWorker"],
          proof: [
            {
              file: "apps/sync-worker/src/main.ts",
              from: "const lock = await acquireSessionLock(database, {",
            },
            {
              file: "packages/db/src/locks.ts",
              from: "export async function acquireSessionLock(",
            },
          ],
        },
        {
          text: "Then come the new image processor and the new website. The site owner checks that each one runs.",
          signals: ["release"],
          boxes: ["imageProcessor"],
          proof: [
            {
              file: "apps/web/src/app/healthz/route.ts",
              from: "export async function GET()",
            },
            { file: "README.md", from: "Each health check answers 200 while" },
          ],
        },
        {
          text: "Users get the new version with the next page they open.",
          signals: ["request", "page"],
          proof: [
            {
              file: "apps/web/next.config.ts",
              from: "const deploymentId = deploymentIdFrom(process.env);",
            },
            {
              file: "apps/web/next.config.ts",
              from: "nextConfig.deploymentId = deploymentId;",
            },
          ],
        },
      ],
      cases: [
        {
          id: "busy-database",
          when: "The database is too busy to be prepared",
          after: 0,
          steps: [
            {
              text: "The new sync worker waits up to 10 seconds to change the database. Then it gives up and stops, so that users don't have to wait behind it. Nothing has changed yet.",
              boxes: ["syncWorker", "database"],
              proof: [
                {
                  file: "packages/db/src/migrate.ts",
                  from: "const LOCK_TIMEOUT_MS",
                },
              ],
            },
            {
              text: "When it is started again, it tries once more. Until that works, no new collections are fetched.",
              boxes: ["syncWorker"],
              proof: [
                {
                  file: "apps/sync-worker/src/main.ts",
                  from: "await migrateDatabase(database);",
                },
              ],
            },
          ],
        },
        {
          id: "new-estimates",
          when: "The new version guesses box sizes differently",
          after: 2,
          tells: { jobs: ["recompute-box-sizes"] },
          steps: [
            {
              text: "The sync worker works out every estimated size again. Sizes that BoardGameGeek lists, or that were set by hand, stay.",
              signals: ["sync job", "games"],
              proof: [
                {
                  file: "packages/collection-sync/src/box-size/recompute-box-sizes.ts",
                  from: "function recomputedSizeOf(",
                },
                {
                  file: "packages/db/src/repositories/games.ts",
                  from: "function sizeRecomputeSourceFilter({",
                },
              ],
            },
            {
              text: "It tells the website which games changed, and users see the new sizes.",
              boxes: ["syncWorker", "website"],
              proof: [
                {
                  file: "packages/collection-sync/src/box-size/recompute-box-sizes.ts",
                  from: "export async function runBoxSizeRecompute(",
                },
              ],
            },
          ],
        },
        {
          id: "new-details",
          when: "The new version shows something about games that was never saved",
          after: 2,
          tells: { jobs: ["refresh-outdated-games"] },
          steps: [
            {
              text: "The sync worker fetches the saved games again, 20 at a time, and only when no user is waiting for anything.",
              signals: ["sync job", "game data", "games"],
              proof: [
                {
                  file: "packages/collection-sync/src/games/refresh-outdated-games.ts",
                  from: "export async function enqueueOutdatedGamesRefresh(",
                },
                {
                  file: "packages/jobs/src/queue.ts",
                  from: "export const JOB_PRIORITY",
                },
              ],
            },
            {
              text: "Until a game has been fetched, its page leaves the new detail out.",
              boxes: ["website"],
              proof: [
                {
                  file: "apps/web/src/components/GameDetail/GameDetail.data.ts",
                  from: "export function gameFacts(",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "correct-box",
      title: "The site owner corrects a box",
      startedBy: "The site owner, when a box looks wrong",
      tells: {
        routes: ["/api/internal/revalidate"],
        guides: ["docs/ops/box-corrections.md"],
      },
      steps: [
        {
          text: "A game comes in a round tin, but the site draws a square box. The site owner looks up the tin's real size.",
          boxes: ["owner", "browser"],
          proof: [
            {
              file: "apps/web/src/lib/game/game-view.ts",
              from: "export function packageShapeOf({",
            },
          ],
        },
        {
          text: "They write the shape and the size into the database, marked as set by hand. While that mark is there, no fetch changes them.",
          signals: ["correction"],
          proof: [
            {
              file: "packages/db/src/repositories/games.ts",
              from: "function unlessManual({",
            },
            {
              file: "docs/ops/box-corrections.md",
              from: "## Setting the shape",
            },
          ],
        },
        {
          text: "Nothing tells the website of a change made by hand, and it renews a game's page only about once a day. So the site owner asks it to redraw this one.",
          boxes: ["owner", "website"],
          proof: [
            {
              file: "apps/web/src/app/api/internal/revalidate/route.ts",
              from: "export async function POST(",
            },
            {
              file: "docs/ops/box-corrections.md",
              from: "## Revalidating the page",
            },
          ],
        },
        {
          text: "The next user who opens the game sees the tin.",
          signals: ["request", "saved data", "page"],
          proof: [
            {
              file: "apps/web/src/app/api/internal/revalidate/route.ts",
              from: "export async function POST(",
            },
            {
              file: "apps/web/src/lib/game/game-view.ts",
              from: "export function packageShapeOf({",
            },
          ],
        },
      ],
      cases: [
        {
          id: "undo",
          when: "The correction is no longer needed",
          after: 0,
          tells: { jobs: ["recompute-box-sizes"] },
          steps: [
            {
              text: "The site owner clears the size and the mark in the database, and adds a job to the queue. The sync worker then fills in an estimate, so the box can be drawn in the meantime.",
              boxes: ["queue"],
              signals: ["correction", "sync job", "games"],
              proof: [
                {
                  file: "docs/ops/box-corrections.md",
                  from: "## Handing it back to BGG",
                },
                {
                  file: "packages/collection-sync/src/box-size/recompute-box-sizes.ts",
                  from: "function recomputedSizeOf(",
                },
              ],
            },
            {
              text: "The shape set by hand stays until the game is next fetched. Then BoardGameGeek's shape replaces it, and if BoardGameGeek lists a size, that replaces the estimate.",
              signals: ["game data", "games"],
              proof: [
                {
                  file: "packages/collection-sync/src/games/game-input.ts",
                  from: "export function toGameInput(",
                },
                {
                  file: "packages/db/src/repositories/games.ts",
                  from: "function unlessManual({",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "remove-collection",
      title: "A user wants their collection removed",
      startedBy:
        "A user, who writes to the site owner on BoardGameGeek, as the Privacy page says",
      tells: { guides: ["docs/ops/removal.md"] },
      steps: [
        {
          text: "The user sends the message from their own BoardGameGeek account. That proves the collection is theirs.",
          boxes: ["bgg", "owner"],
          proof: [
            {
              file: "docs/ops/removal.md",
              from: "A visitor asks for removal with a message on BoardGameGeek",
            },
          ],
        },
        {
          text: "The site owner deletes the collection from the database, and takes it off the home page if it is there. The user's name goes on a list never to fetch again: only the name stays, with the date.",
          signals: ["correction"],
          proof: [
            { file: "docs/ops/removal.md", from: "## What removal does" },
            {
              file: "packages/db/src/schema/blocked-usernames.ts",
              from: "export const blockedUsernames",
            },
          ],
        },
        {
          text: "They also delete the page views of that collection from the analytics, and then send a reply. If a fetch was running, the reply says that the job queue keeps a copy of the name for up to 8 days.",
          boxes: ["owner", "analytics"],
          proof: [
            {
              file: "docs/ops/removal.md",
              from: "### Then Umami's page views",
            },
          ],
        },
        {
          text: "From now on, that collection's address says that it is not here. The games keep their own pages. Backups that still hold it are gone after 7 days, and the programs' logs that name it after 14 days.",
          signals: ["request", "saved data", "page"],
          proof: [
            {
              file: "apps/web/src/lib/sync/unknown-users.ts",
              from: "export async function checkUserPath(",
            },
            { file: "docs/adr/0013-database-backups.md", from: "## Decision" },
            {
              file: "apps/web/src/app/privacy/page.tsx",
              from: "within 14 days.",
            },
          ],
        },
      ],
      cases: [
        {
          id: "lost-account",
          when: "The user can't get into their BoardGameGeek account any more",
          after: 0,
          steps: [
            {
              text: "They send an email instead, with the name of the collection. The site owner goes on from there.",
              boxes: ["owner"],
              proof: [
                {
                  file: "docs/ops/removal.md",
                  from: "A visitor asks for removal with a message on BoardGameGeek",
                },
                {
                  file: "apps/web/src/lib/navigation/external-links.ts",
                  from: "export const LEGAL_EMAIL",
                },
              ],
            },
          ],
        },
        {
          id: "being-fetched",
          when: "The collection is being fetched at that moment",
          after: 2,
          steps: [
            {
              text: "The sync worker sees that the name is on the list, stops, and saves nothing of that collection.",
              boxes: ["syncWorker", "database"],
              proof: [
                {
                  file: "packages/collection-sync/src/sync/collection-sync-service.ts",
                  from: "async #stopIfBlocked({",
                },
              ],
            },
          ],
        },
        {
          id: "backup",
          when: "The database is later restored from an older backup",
          after: 4,
          steps: [
            {
              text: "The backup still holds the user's collection. The site owner looks up which collections were removed since then and removes them again before the site starts.",
              signals: ["correction"],
              proof: [
                {
                  file: "docs/ops/removal.md",
                  from: "## After restoring a backup",
                },
              ],
            },
          ],
        },
        {
          id: "changed-mind",
          when: "The user wants it back",
          after: 4,
          steps: [
            {
              text: "The site owner takes the name off the list. The next time someone opens the collection, it is fetched as if for the first time.",
              signals: [
                "correction",
                "request",
                "pass",
                "pass check",
                "new job",
              ],
              proof: [
                { file: "docs/ops/removal.md", from: "## Undoing it" },
                {
                  file: "packages/collection-sync/src/requests/request-sync.ts",
                  from: "export async function isUsernameUnavailable(",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "home-page-list",
      title: "The site owner puts a collection on the home page",
      startedBy: "The site owner",
      tells: { routes: ["/"] },
      steps: [
        {
          text: "The home page links to collections the site owner picked, for users without one of their own. The site owner adds a name and a short line about it to a list in the code.",
          boxes: ["owner"],
          code: {
            file: "apps/web/curated-collections.json",
            from: "[",
            lines: 6,
          },
        },
        {
          text: "They release a new website. If a name is written in a way that BoardGameGeek doesn't allow, the release stops.",
          signals: ["release"],
          proof: [
            {
              file: "apps/web/src/lib/collection/curated-collections.ts",
              from: "export function parseCuratedCollections(",
            },
          ],
        },
        {
          text: "The home page shows the new link.",
          signals: ["request", "page"],
          proof: [
            {
              file: "apps/web/src/components/CuratedCollections/CuratedCollections.component.tsx",
              from: "export function CuratedCollections({",
            },
          ],
        },
      ],
      cases: [],
    },
  ],
};
