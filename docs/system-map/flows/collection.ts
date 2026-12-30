/** What happens around a collection. */
import type { FlowGroup } from "yagram";

export const COLLECTION_FLOWS: FlowGroup = {
  title: "A collection",
  flows: [
    {
      id: "first-visit",
      title: "A user opens their collection for the first time",
      startedBy: "A user, who types their BoardGameGeek name on the home page",
      tells: {
        routes: ["/", "/u/[uId]", "/api/sync/[uId]", "/api/sync/[uId]/events"],
        jobs: ["collection", "thing"],
      },
      steps: [
        {
          text: "The user types their name and presses “Open collection”. The website has nothing saved under that name, and the page says so.",
          signals: ["request", "saved data", "page"],
          proof: [
            {
              file: "apps/web/src/components/UsernameForm/UsernameForm.hooks.ts",
              from: "export function useUsernameForm()",
            },
            {
              file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
              from: "export function describeSync({",
            },
          ],
        },
        {
          text: "Only a person may start a fetch, which means getting games from BoardGameGeek. The bot check gives the user's browser a pass, and the website checks that it is real.",
          signals: ["pass", "pass check"],
          code: {
            file: "apps/web/src/lib/security/turnstile.ts",
            from: "export async function verifyTurnstileTokenWith(",
            lines: 24,
          },
        },
        {
          text: "The website adds a job to the queue, the list of work that waits its turn: fetch the user's collection. The page now says it is checking BoardGameGeek.",
          signals: ["new job"],
          proof: [
            {
              file: "packages/collection-sync/src/requests/request-sync.ts",
              from: "export async function requestCollectionSync(",
            },
          ],
        },
        {
          text: "The sync worker takes the job and asks BoardGameGeek which games are on the user's list.",
          signals: ["sync job", "game data"],
          proof: [
            {
              file: "packages/collection-sync/src/sync/collection-sync-service.ts",
              from: "async runCollectionJob(",
            },
          ],
        },
        {
          text: "Some of those games are already saved from other people's collections. For the rest, the sync worker asks BoardGameGeek for 20 games at a time and saves each batch.",
          signals: ["game data", "games"],
          proof: [
            {
              file: "packages/collection-sync/src/sync/collection-sync-service.ts",
              from: "async #queueBatches({",
            },
            {
              file: "packages/collection-sync/src/sync/jobs.ts",
              from: "export const THING_BATCH_SIZE = 20;",
            },
          ],
        },
        {
          text: "After each batch, the database tells the website, which tells the user's open page. The new boxes appear, and a line counts along: “20 of 60 games.”",
          signals: ["change", "live update"],
          proof: [
            {
              file: "packages/db/src/repositories/collection-syncs.ts",
              from: "export async function recordCollectionSyncProgress(",
            },
            {
              file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
              from: "export function describeProgress(",
            },
          ],
        },
        {
          text: "The last batch arrives and the count goes away. The user sees all 60 games. A few covers may still be on their way.",
          signals: ["change", "live update"],
          proof: [
            {
              file: "packages/collection-sync/src/sync/collection-sync-service.ts",
              from: "async #writeItems({",
            },
            {
              file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
              from: "export function describeProgress(",
            },
          ],
        },
      ],
      cases: [
        {
          id: "unknown-name",
          when: "The user mistyped the name, and nobody on BoardGameGeek has it",
          after: 4,
          tells: { routes: ["/api/sync/[uId]"] },
          steps: [
            {
              text: "BoardGameGeek doesn't know the name. The sync worker saves that answer, so nobody has to ask again for an hour.",
              signals: ["game data", "games"],
              proof: [
                {
                  file: "packages/db/src/repositories/not-found-usernames.ts",
                  from: "export async function recordUnknownUsername(",
                },
                {
                  file: "packages/collection-sync/src/requests/freshness.ts",
                  from: "export const UNKNOWN_USERNAME_MAX_AGE_SECONDS",
                },
              ],
            },
            {
              text: "The page says that nobody on BoardGameGeek has that name. Opened again within the hour, it says that the collection is not here.",
              signals: ["change", "live update"],
              proof: [
                {
                  file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
                  from: "export function describeSync({",
                },
              ],
            },
          ],
        },
        {
          id: "not-a-name",
          when: "The user leaves the field empty, or types something that can't be a name",
          after: 0,
          steps: [
            {
              text: "The page says so beside the field. It asks the website for nothing, and the user can correct it.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/UsernameForm/UsernameForm.hooks.ts",
                  from: "function usernameError(",
                },
                {
                  file: "apps/web/src/components/UsernameForm/UsernameForm.hooks.ts",
                  from: "function handleSubmit(",
                },
              ],
            },
          ],
        },
        {
          id: "closes-page",
          when: "The user closes the page while the games are being fetched",
          after: 3,
          steps: [
            {
              text: "The job is already in the queue, so the sync worker fetches the games anyway.",
              signals: ["sync job", "game data", "games"],
              proof: [
                {
                  file: "packages/collection-sync/src/sync/collection-sync-service.ts",
                  from: "async runCollectionJob(",
                },
              ],
            },
            {
              text: "When the user comes back, the collection is there and opens at once.",
              signals: ["request", "saved data", "page"],
              proof: [
                {
                  file: "apps/web/src/lib/collection/collections.ts",
                  from: "export async function loadCollectionPage({",
                },
              ],
            },
          ],
        },
        {
          id: "bot-check-fails",
          when: "The bot check gives no pass, or is down",
          after: 1,
          steps: [
            {
              text: "The website fetches nothing without a pass. The page says what went wrong with the check and shows a button to try again.",
              boxes: ["botCheck", "browser"],
              proof: [
                {
                  file: "apps/web/src/lib/sync/visitor-start.ts",
                  from: "async function startVerified({",
                },
                {
                  file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
                  from: "export function describeStartResult({",
                },
              ],
            },
            {
              text: "The user presses it, and the bot check looks at the browser once more. An automated program gets no further.",
              signals: ["pass"],
              proof: [
                {
                  file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
                  from: "export function syncButtonLabel({",
                },
                {
                  file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
                  from: "export async function startSync({",
                },
              ],
            },
          ],
        },
        {
          id: "bot-check-asks",
          when: "The bot check can't tell whether the user is a person",
          after: 1,
          steps: [
            {
              text: "It shows a small question on the page. The user answers it, their browser gets the pass, and the fetch goes on.",
              signals: ["pass", "pass check"],
              proof: [
                {
                  file: "apps/web/src/components/Turnstile/Turnstile.component.tsx",
                  from: "export function TurnstileProvider(",
                },
              ],
            },
          ],
        },
        {
          id: "no-javascript",
          when: "The user's browser runs no JavaScript",
          after: 0,
          steps: [
            {
              text: "“Open collection” only loads the home page again. A link straight to a collection opens a page that says it needs JavaScript. Nothing is fetched.",
              signals: ["request", "page"],
              proof: [
                {
                  file: "apps/web/src/components/CollectionSection/CollectionSectionSkeleton.component.tsx",
                  from: "<noscript>",
                },
                {
                  file: "apps/web/src/components/UsernameForm/UsernameForm.component.tsx",
                  from: "<form",
                },
              ],
            },
          ],
        },
        {
          id: "bgg-down",
          when: "BoardGameGeek is down or takes too long",
          after: 3,
          steps: [
            {
              text: "The sync worker asks again, with a wait before each try, and gives up after a while.",
              signals: ["sync job"],
              boxes: ["bgg"],
              proof: [
                {
                  file: "packages/boardgamegeek/src/transport/http.ts",
                  from: "async get({",
                },
                {
                  file: "packages/collection-sync/src/sync/jobs.ts",
                  from: "export const COLLECTION_JOB = defineJob({",
                },
              ],
            },
            {
              text: "The page tells the user the collection could not be fetched and offers to try again.",
              signals: ["change", "live update"],
              proof: [
                {
                  file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
                  from: "function describeFailure({",
                },
                {
                  file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
                  from: "export function syncButtonLabel({",
                },
              ],
            },
          ],
        },
        {
          id: "busy",
          when: "Too many collections are waiting already, or the user asked for 10 new names within the hour",
          after: 2,
          steps: [
            {
              text: "If 50 collections are waiting or being fetched, or this internet connection asked for 10 new names within the hour, the website adds no job.",
              boxes: ["website", "queue"],
              code: {
                file: "packages/collection-sync/src/requests/caps.ts",
                from: "export const SYNC_QUEUE_CAP = 50;",
                lines: 7,
              },
            },
            {
              text: "The page says “Busy, try again in a few minutes.” Collections that are already saved still open.",
              signals: ["page"],
              proof: [
                {
                  file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
                  from: "export function describeStartResult({",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "return-visit",
      title: "A user comes back a week later",
      startedBy: "A user, who opens their collection again",
      tells: { routes: ["/u/[uId]", "/api/sync/[uId]"], jobs: ["collection"] },
      steps: [
        {
          text: "The user's browser asks for the collection. The website has it saved, so the user sees their games at once, as they were a week ago.",
          signals: ["request", "saved data", "page"],
          proof: [
            {
              file: "apps/web/src/lib/collection/collections.ts",
              from: "export async function loadCollectionPage({",
            },
          ],
        },
        {
          text: "The user may have bought a game since. A saved collection older than a day is fetched again, so the browser gets a pass and the website adds a job.",
          signals: ["pass", "pass check", "new job"],
          proof: [
            {
              file: "apps/web/src/lib/sync/sync.ts",
              from: "export function needsSync({",
            },
            {
              file: "packages/collection-sync/src/requests/freshness.ts",
              from: "export const COLLECTION_MAX_AGE_SECONDS",
            },
          ],
        },
        {
          text: "The sync worker asks BoardGameGeek for the user's list again. It adds the games that are new there and takes out the ones that are gone. If the list is empty by now, none is left.",
          signals: ["sync job", "game data", "games"],
          proof: [
            {
              file: "packages/collection-sync/src/sync/collection-sync-service.ts",
              from: "async #writeItems({",
            },
          ],
        },
        {
          text: "The open page updates by itself and shows the games the user bought.",
          signals: ["change", "live update"],
          proof: [
            {
              file: "apps/web/src/components/SyncWatcher/SyncWatcher.hooks.ts",
              from: "export function useRefreshOnSyncProgress({",
            },
          ],
        },
      ],
      cases: [
        {
          id: "same-day",
          when: "The collection was fetched less than a day ago",
          after: 1,
          steps: [
            {
              text: "That is recent enough. The page stays as it is, and nobody asks BoardGameGeek, unless a new version of the site needs more than the saved copy has.",
              boxes: ["website", "browser"],
              proof: [
                {
                  file: "apps/web/src/lib/sync/sync.ts",
                  from: "export function needsSync({",
                },
              ],
            },
          ],
        },
        {
          id: "refresh",
          when: "The user just added a game on BoardGameGeek and presses “Refresh from BGG”",
          after: 1,
          tells: { routes: ["/api/refresh/[uId]"] },
          steps: [
            {
              text: "BGG is short for BoardGameGeek. After the bot check, the website adds a job even though the saved copy is recent, and puts it ahead of the other collections.",
              signals: ["request", "pass", "pass check", "new job"],
              proof: [
                {
                  file: "packages/collection-sync/src/requests/request-sync.ts",
                  from: "function priorityOf({",
                },
                {
                  file: "apps/web/src/app/api/refresh/[uId]/route.ts",
                  from: "export async function POST(",
                },
              ],
            },
            {
              text: "The sync worker fetches the list, and the new game appears. The user can press the button again after a minute.",
              signals: [
                "sync job",
                "game data",
                "games",
                "change",
                "live update",
              ],
              proof: [
                {
                  file: "packages/collection-sync/src/sync/collection-sync-service.ts",
                  from: "async #writeItems({",
                },
                {
                  file: "packages/collection-sync/src/requests/freshness.ts",
                  from: "export const SYNC_THROTTLE_SECONDS",
                },
              ],
            },
          ],
        },
        {
          id: "bgg-down",
          when: "BoardGameGeek is down",
          after: 2,
          steps: [
            {
              text: "The sync worker gets no list and gives up. It removes nothing.",
              signals: ["sync job"],
              boxes: ["bgg"],
              proof: [
                {
                  file: "packages/collection-sync/src/sync/collection-sync-service.ts",
                  from: "async #fail({",
                },
              ],
            },
            {
              text: "The user keeps seeing last week's games, with a line that says BoardGameGeek is unavailable and how old this copy is.",
              signals: ["change", "live update"],
              proof: [
                {
                  file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
                  from: "function describeFailure({",
                },
              ],
            },
          ],
        },
        {
          id: "renamed",
          when: "The user has changed their name on BoardGameGeek",
          after: 2,
          steps: [
            {
              text: "BoardGameGeek no longer knows the old name, so the sync worker deletes the collection saved under it.",
              signals: ["sync job", "game data", "games"],
              proof: [
                {
                  file: "packages/db/src/repositories/not-found-usernames.ts",
                  from: "export async function recordUnknownUsername(",
                },
              ],
            },
            {
              text: "The page says that nobody on BoardGameGeek has that name. The user types their new one, and it is fetched as a new collection.",
              signals: ["change", "live update"],
              proof: [
                {
                  file: "apps/web/src/components/SyncWatcher/SyncWatcher.data.ts",
                  from: "export function describeSync({",
                },
              ],
            },
          ],
        },
        {
          id: "database-down",
          when: "Our database does not answer",
          after: 0,
          steps: [
            {
              text: "The user's browser asks for the collection, but the website can't read it.",
              signals: ["request"],
              boxes: ["database"],
              proof: [
                {
                  file: "apps/web/src/proxy.ts",
                  from: 'if (answer.kind === "read_failed") {',
                },
              ],
            },
            {
              text: "The user gets a short page that says something went wrong and asks them to try again in a few minutes.",
              signals: ["page"],
              proof: [
                {
                  file: "apps/web/src/lib/server/unavailable-page.ts",
                  from: "<p>This page cannot be shown right now",
                },
                {
                  file: "apps/web/src/lib/server/unavailable-page.ts",
                  from: "export function unavailableResponse(",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "browse",
      title: "A user looks through their collection",
      startedBy: "A user, on their open collection",
      tells: { routes: ["/u/[uId]"] },
      steps: [
        {
          text: "The page shows the games the user owns. An expansion is listed under its game, which then shows even if they don't own it. If that game is on none of their lists, the expansion is left out.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "export const DEFAULT_COLLECTION_QUERY",
            },
            {
              file: "packages/collection-sync/src/sync/collection-sync-service.ts",
              from: "async #wantedEntries({",
            },
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "export function selectCollectionEntries",
            },
          ],
        },
        {
          text: "On BoardGameGeek, a list has shelves, such as games someone owns or wishes for. The user ticks the wishlist too. Those games came with the page, so they show at once.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/lib/collection/shelves.ts",
              from: "const SHELF_DETAILS",
            },
            {
              file: "apps/web/src/components/CollectionBrowser/CollectionBrowser.data.ts",
              from: "export function toggleShelf({",
            },
          ],
        },
        {
          text: "The boxes can stand in a column, in a grid, or side by side as in a bookcase, with only their spines showing. The browser remembers the user's choice for the next collection.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "export const COLLECTION_VIEWS",
            },
            {
              file: "apps/web/src/components/CollectionBrowser/CollectionBrowser.hooks.ts",
              from: "function writeStoredView(",
            },
          ],
        },
        {
          text: "The user presses “Show flat covers” to see pictures instead of boxes. The browser remembers that too.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/components/CollectionWall/CollectionWall.constants.ts",
              from: "export const SHOW_FLAT_COVERS_LABEL",
            },
            {
              file: "apps/web/src/components/GameBoxViewer/BoxViewStore.ts",
              from: "choose(mode: BoxViewMode): void {",
            },
          ],
        },
        {
          text: "The shelves and the column, grid or spines are in the page's address, so the Back button undoes them. After a reload, the user is at the same game again.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "export function collectionQueryString(",
            },
            {
              file: "apps/web/src/components/CollectionBrowser/ReloadPlace.ts",
              from: "export function returnToReloadPlace(",
            },
          ],
        },
      ],
      cases: [
        {
          id: "no-shelf",
          when: "The user unticks every shelf",
          after: 1,
          steps: [
            {
              text: "Every game that is on any shelf shows. A game the user only rated or played, without putting it on a shelf, is left out from the start.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/lib/collection/collection-state.ts",
                  from: "function isOnChosenShelf({",
                },
                {
                  file: "packages/boardgamegeek/src/endpoints/collection.ts",
                  from: "return mergeByGame(result.data.items.item.filter(hasAnyStatus));",
                },
              ],
            },
          ],
        },
        {
          id: "empty-shelf",
          when: "The user owns no games, or a link opens a shelf that is empty",
          after: 1,
          steps: [
            {
              text: "The page says so, and links to their collection on BoardGameGeek, where the user can add some.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/CollectionBrowser/EmptyState.component.tsx",
                  from: 'if (kind === "shelves") {',
                },
              ],
            },
          ],
        },
        {
          id: "spine-expansions",
          when: "The user wants to see a game's expansions among the spines",
          after: 3,
          steps: [
            {
              text: "Under the spine is a button with their number. The user presses it, and a list opens. Each name in it opens that expansion.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/CollectionViews/SpineEntry.component.tsx",
                  from: "export function SpineEntry({",
                },
                {
                  file: "apps/web/src/components/CollectionViews/ExpansionList.component.tsx",
                  from: "export function ExpansionList({",
                },
              ],
            },
          ],
        },
        {
          id: "slow-device",
          when: "The user's phone is too slow for 3D",
          after: 0,
          steps: [
            {
              text: "The browser shows flat covers instead of boxes. Everything else works the same, and a switch lets them try 3D.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.data.ts",
                  from: "export function resolveBoxView(",
                },
                {
                  file: "apps/web/src/components/CollectionWall/CollectionWall.data.ts",
                  from: "export function wallSwitchLabel({",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "pick-a-game",
      title: "A user looks for a game to play tonight",
      startedBy: "A user, on their open collection",
      tells: { routes: ["/u/[uId]"] },
      steps: [
        {
          text: "Three friends are coming over. The user picks four players and a play time of 30 to 60 minutes, and only the games that fit stay.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "function matchesPlayers({",
            },
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "function matchesPlayTime({",
            },
          ],
        },
        {
          text: "They can ask for more: games that are best with four, that are not too complex, or that the owner rated highly. Where the owner gave no rating, BoardGameGeek's average counts.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "function matcherFor({",
            },
          ],
        },
        {
          text: "They press “Select tags”. A list opens of what the games are about and how they are played. They tick one, and only the games that have it stay. “Done” closes the list. A tag's x takes it away.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/components/CollectionBrowser/TagDialog.component.tsx",
              from: "export function TagDialog({",
            },
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "function matcherFor({",
            },
          ],
        },
        {
          text: "They sort what is left by BoardGameGeek's rating, with the best first. A button beside it turns the order around.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "const SORT_DIRECTIONS",
            },
            {
              file: "apps/web/src/components/CollectionBrowser/CollectionBrowser.data.ts",
              from: "export function reversedDirection(",
            },
          ],
        },
        {
          text: "Every game came with the page, so the browser does all of this by itself, at once. The choices are in the address at the top of the browser, and sending that address shows the friends the same games.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "export function selectCollectionEntries<",
            },
            {
              file: "apps/web/src/lib/collection/collection-state.ts",
              from: "export function collectionQueryString(",
            },
          ],
        },
      ],
      cases: [
        {
          id: "by-name",
          when: "The user knows what the game is called",
          after: 0,
          steps: [
            {
              text: "They type part of its name in the search field, and only the games that match stay. It finds tags too. If nothing matches, games with a similar name show.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/lib/collection/collection-search.ts",
                  from: "export function searchGames<",
                },
              ],
            },
          ],
        },
        {
          id: "nothing-fits",
          when: "No game fits",
          after: 2,
          steps: [
            {
              text: "The page says so. “Clear filters” brings the games back, and keeps the shelves, the order and the view. It is there whenever something is left out.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/CollectionBrowser/EmptyState.component.tsx",
                  from: 'if (kind === "filters") {',
                },
                {
                  file: "apps/web/src/lib/collection/collection-state.ts",
                  from: "export function withoutSearchOrFilter(",
                },
              ],
            },
          ],
        },
        {
          id: "small-window",
          when: "The user is on a phone",
          after: 0,
          steps: [
            {
              text: "The search and a “Filter” button stay at the top of the screen as the games scroll. The button opens the other choices in a window over the games.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/CollectionBrowser/CollectionBrowser.data.ts",
                  from: "export function filterOpenerLabel(",
                },
                {
                  file: "apps/web/src/components/CollectionBrowser/CollectionBrowser.hooks.ts",
                  from: "export function useFilterDialog(",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "open-from-collection",
      title: "A user opens a game from the collection",
      startedBy: "A user, who clicks a box",
      tells: { routes: ["/u/[uId]/g/[gId]"] },
      steps: [
        {
          text: "The user clicks a box, and their browser asks the website for that game.",
          signals: ["request"],
          proof: [
            {
              file: "apps/web/src/components/CollectionViews/EntryText.component.tsx",
              from: "export function EntryText({",
            },
          ],
        },
        {
          text: "The website answers with what it has saved: how many can play, how long it takes, how complex it is, and the user's own rating.",
          signals: ["saved data", "page"],
          proof: [
            {
              file: "apps/web/src/components/GameSection/CollectionGameSection.component.tsx",
              from: "export async function CollectionGameSection({",
            },
            {
              file: "apps/web/src/lib/collection/collection-badges.ts",
              from: "export function collectionBadges(",
            },
          ],
        },
        {
          text: "The game opens next to the collection, and the box moves over to it. On a phone or in a small window, it covers part of the collection instead.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/components/CollectionSplit/CollectionSplit.component.tsx",
              from: "export function CollectionSplit({",
            },
            {
              file: "apps/web/src/components/GameSheet/GameSheet.constants.ts",
              from: "export const SHEET_QUERY",
            },
          ],
        },
        {
          text: "The user goes on to the next or the previous game. Or they close this one, with the X, the link back or the Escape key, and are where they were in the collection.",
          signals: ["request", "saved data", "page"],
          proof: [
            {
              file: "apps/web/src/components/CollectionNav/NeighbourLink.component.tsx",
              from: "export function NeighbourLink({",
            },
            {
              file: "apps/web/src/components/CollectionSplit/CollectionSplit.hooks.ts",
              from: "function closePane({",
            },
          ],
        },
      ],
      cases: [
        {
          id: "connection-lost",
          when: "The user's connection drops as they click",
          after: 1,
          steps: [
            {
              text: "The collection stays as it was. A note where the game would be says that it could not be shown, with a button to try again.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/CollectionSplit/GameFailureNotice.component.tsx",
                  from: "export function GameFailureNotice({",
                },
              ],
            },
            {
              text: "The page also tries again by itself, and the game opens once the connection is back.",
              signals: ["request", "page"],
              proof: [
                {
                  file: "apps/web/src/lib/navigation/held-navigations.ts",
                  from: 'window.addEventListener("online", () => {',
                },
                {
                  file: "apps/web/src/lib/navigation/held-navigations.ts",
                  from: "#schedule(): void {",
                },
              ],
            },
          ],
        },
        {
          id: "divider",
          when: "The user wants more room for the game, or for the collection",
          after: 3,
          steps: [
            {
              text: "On a wide screen they drag the line between the two, click it, or move it with the keyboard. The browser remembers where they leave it, for the next game, in a cookie that lasts a year.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/CollectionSplit/CollectionSplit.hooks.ts",
                  from: "export function useSplitDivider(",
                },
                {
                  file: "apps/web/src/components/CollectionSplit/SplitStore.ts",
                  from: "save(): void {",
                },
              ],
            },
          ],
        },
        {
          id: "sheet",
          when: "The user is on a phone and wants to see the collection behind the game",
          after: 3,
          steps: [
            {
              text: "They drag down the handle at the top of the game. It stops at three heights, and dragging it lower closes the game.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/GameSheet/GameSheet.constants.ts",
                  from: "export const SHEET_HEIGHTS",
                },
                {
                  file: "apps/web/src/components/GameSheet/GameSheet.data.ts",
                  from: "export function sheetSettleOf({",
                },
              ],
            },
          ],
        },
        {
          id: "tag",
          when: "The user wants more games like this one",
          after: 2,
          steps: [
            {
              text: "They press one of its tags, such as a theme. The collection now shows only the games with that tag, and the game stays open. Pressing the tag again brings the others back.",
              signals: ["request", "saved data", "page"],
              proof: [
                {
                  file: "apps/web/src/components/CollectionBrowser/CollectionBrowser.data.ts",
                  from: "export function pressTag({",
                },
                {
                  file: "apps/web/src/components/GameDetail/TagButton.component.tsx",
                  from: "export function TagButton({",
                },
              ],
            },
          ],
        },
        {
          id: "expansion",
          when: "The user wants to see one of the expansions they have for it",
          after: 2,
          steps: [
            {
              text: "Its name is in a list, with a small picture that comes from BoardGameGeek until there is a copy of our own. They press it, and it opens in the same place. A link there leads back.",
              signals: ["request", "saved data", "page"],
              proof: [
                {
                  file: "apps/web/src/components/GameDetail/OwnerExpansions.component.tsx",
                  from: "export function OwnerExpansions({",
                },
                {
                  file: "apps/web/src/lib/game/game-view.ts",
                  from: "export function resolveGameImages({",
                },
              ],
            },
          ],
        },
        {
          id: "elsewhere",
          when: "The user wants to send only the game to a friend",
          after: 2,
          steps: [
            {
              text: "“View on Meeplewall” opens the game on a page of its own, without the collection. “View on BoardGameGeek” opens it there.",
              signals: ["request", "saved data", "page"],
              proof: [
                {
                  file: "apps/web/src/components/GameDetail/GameDetail.component.tsx",
                  from: "<div className={styles.sources}>",
                },
              ],
            },
          ],
        },
        {
          id: "not-in-collection",
          when: "Someone follows an old link to a game the user has since removed",
          after: 0,
          steps: [
            {
              text: "The website sees that the game is no longer in that collection and sends the browser to the game's own page.",
              signals: ["request", "saved data", "page"],
              proof: [
                {
                  file: "apps/web/src/lib/game/game-redirect.ts",
                  from: "function collectionCheck({",
                },
                {
                  file: "apps/web/src/proxy.ts",
                  from: 'if (answer.kind === "uncollected") {',
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};
