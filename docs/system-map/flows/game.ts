/** What happens around one game and its box. */
import type { FlowGroup } from "yagram";

export const GAME_FLOWS: FlowGroup = {
  title: "A game",
  flows: [
    {
      id: "game-page",
      title: "A user follows a link to a game",
      startedBy: "A user, who opens a link that a friend sent",
      tells: { routes: ["/g/[gId]"] },
      steps: [
        {
          text: "The user's browser asks the website for the game, which it already has saved.",
          signals: ["request", "saved data"],
          proof: [
            {
              file: "apps/web/src/lib/game/games.ts",
              from: "export async function loadGame({",
            },
          ],
        },
        {
          text: "The website sends the page: the description, who made the game, how many can play, and its expansions.",
          signals: ["page"],
          proof: [
            {
              file: "apps/web/src/components/GameDetail/GameDetail.component.tsx",
              from: "export function GameDetail({",
            },
          ],
        },
        {
          text: "The browser loads the cover from the cover storage and draws the box in its real proportions.",
          signals: ["cover"],
          proof: [
            {
              file: "apps/web/src/lib/game/game-view.ts",
              from: "export function toGameBoxInput({",
            },
            {
              file: "packages/storage/src/public-url.ts",
              from: "export function publicObjectUrl({",
            },
          ],
        },
      ],
      cases: [
        {
          id: "related",
          when: "The user presses one of the expansions or related games",
          after: 3,
          steps: [
            {
              text: "If that game is saved here, its page opens. If not, the link leads to BoardGameGeek, and says so beforehand.",
              signals: ["request", "saved data", "page"],
              proof: [
                {
                  file: "apps/web/src/components/GameDetail/RelatedGameLink.component.tsx",
                  from: "export function RelatedGameLink({",
                },
              ],
            },
          ],
        },
        {
          id: "credits",
          when: "The game has too many designers, artists or publishers to list",
          after: 2,
          steps: [
            {
              text: "The page shows the first few, and a button with how many more there are. The user presses it, and the rest appear.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/GameDetail/CreditNames.component.tsx",
                  from: "export function CreditNames({",
                },
                {
                  file: "apps/web/src/components/GameDetail/GameDetail.data.ts",
                  from: "const CREDIT_ROWS",
                },
              ],
            },
          ],
        },
        {
          id: "old-link",
          when: "The link is an old one, and the game has another name now",
          after: 0,
          steps: [
            {
              text: "The number in the link says which game it is. The website sends the browser on to the address with today's name.",
              signals: ["request", "saved data", "page"],
              proof: [
                {
                  file: "apps/web/src/lib/game/game-redirect.ts",
                  from: "export function canonicalGamePath({",
                },
                {
                  file: "apps/web/src/proxy.ts",
                  from: 'if (answer.kind === "canonical") {',
                },
              ],
            },
          ],
        },
        {
          id: "no-game",
          when: "The link can't be that of a game",
          after: 0,
          steps: [
            {
              text: "The website sees that without looking anything up. The page says “Not found” and links to the home page.",
              signals: ["request", "page"],
              proof: [
                {
                  file: "apps/web/src/lib/game/game-redirect.ts",
                  from: "export function parseGamePath(",
                },
                {
                  file: "apps/web/src/app/not-found.tsx",
                  from: "export default function NotFound()",
                },
              ],
            },
          ],
        },
        {
          id: "size-unknown",
          when: "BoardGameGeek doesn't say how big the box is",
          after: 2,
          steps: [
            {
              text: "The box is drawn at a likely size for that kind of game, and a line under it says the size is an estimate.",
              boxes: ["browser"],
              proof: [
                {
                  file: "packages/collection-sync/src/games/game-input.ts",
                  from: "function boxSizeOf(",
                },
                {
                  file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.constants.ts",
                  from: "export const ESTIMATED_SIZE_NOTE",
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
              text: "The website keeps a copy of a game's page, for a week at most. If it has one, the user sees that.",
              signals: ["request", "page"],
              proof: [
                {
                  file: "apps/web/src/lib/game/games.ts",
                  from: "export async function loadGame({",
                },
                {
                  file: "apps/web/src/lib/server/read-grace.ts",
                  from: "export async function withinReadGrace<",
                },
              ],
            },
            {
              text: "If it has none, the user gets a page that says something went wrong, with a button to try again.",
              signals: ["page"],
              proof: [
                {
                  file: "apps/web/src/app/error.tsx",
                  from: "export default function RootError(",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "turn-the-box",
      title: "A user looks at a box from all sides",
      startedBy: "A user, on a game's page",
      tells: { routes: ["/g/[gId]", "/u/[uId]/g/[gId]"] },
      steps: [
        {
          text: "The box swings gently by itself, unless the user's device asks for less motion. The user drags it, and it turns with them. A few seconds after they let go, it swings again.",
          boxes: ["browser"],
          proof: [
            {
              file: "packages/renderer/src/motion/BoxMotion.ts",
              from: "frame({ now, deltaMs }",
            },
            {
              file: "packages/renderer/src/motion/motionMath.ts",
              from: "export const RESUME_DELAY_MS",
            },
          ],
        },
        {
          text: "They zoom in and out with the buttons under the box, and “Reset view” turns it back to how it was. On a computer, holding Ctrl or Cmd while scrolling zooms too.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.constants.ts",
              from: "export const TURN_BUTTONS: TurnButtonSpec[]",
            },
            {
              file: "packages/renderer/src/motion/BoxTrackballControls.ts",
              from: "export function isZoomWheel(",
            },
          ],
        },
        {
          text: "The user presses “Show flat cover” to see the picture alone. The browser remembers that for the next game, and “Try 3D” brings the box back.",
          boxes: ["browser"],
          proof: [
            {
              file: "apps/web/src/components/GameBoxViewer/BoxViewStore.ts",
              from: "choose(mode: BoxViewMode): void {",
            },
            {
              file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.data.ts",
              from: "export function switchLabel({",
            },
          ],
        },
        {
          text: "The browser draws the box itself, so none of this asks the website for anything.",
          boxes: ["browser"],
          proof: [
            {
              file: "packages/renderer/src/motion/BoxMotion.ts",
              from: "#applyTween(now: number): void {",
            },
          ],
        },
      ],
      cases: [
        {
          id: "keyboard",
          when: "The user has no mouse",
          after: 0,
          steps: [
            {
              text: "They move to the box with the Tab key. The arrow keys turn it, plus and minus zoom, and Home puts it back.",
              boxes: ["browser"],
              proof: [
                {
                  file: "packages/renderer/src/motion/motionMath.ts",
                  from: "export function viewKeyFor({",
                },
              ],
            },
          ],
        },
        {
          id: "scrolling",
          when: "The user is on a phone and only wants to scroll past the box",
          after: 0,
          steps: [
            {
              text: "Moving a finger up or down scrolls the page, also when it starts on the box. Moving it sideways turns the box, and two fingers zoom.",
              boxes: ["browser"],
              proof: [
                {
                  file: "packages/renderer/src/scene/GameBoxScene.ts",
                  from: 'this.#renderer.domElement.style.touchAction = "pan-y";',
                },
                {
                  file: "packages/renderer/src/motion/BoxTrackballControls.ts",
                  from: "#keptFromPage(event: PointerEvent): boolean {",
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
              text: "The browser shows the flat cover, at once or after trying 3D for a moment, with a line that says why. It starts flat from then on. The user can still press “Try 3D”.",
              boxes: ["browser"],
              proof: [
                {
                  file: "packages/renderer/src/loading/FrameTimeProbe.ts",
                  from: "export class FrameTimeProbe",
                },
                {
                  file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.data.ts",
                  from: "export function resolveBoxView(",
                },
                {
                  file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.data.ts",
                  from: "export function switchLabel({",
                },
              ],
            },
          ],
        },
        {
          id: "no-3d",
          when: "The 3D box can't be drawn",
          after: 0,
          steps: [
            {
              text: "The browser shows the flat cover, with a line under it that says why: it can't draw in 3D, or the 3D or this box's cover could not load.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.constants.ts",
                  from: "export const NO_WEBGL_LINE",
                },
                {
                  file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.constants.ts",
                  from: "export const LOAD_FAILED_LINE",
                },
                {
                  file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.constants.ts",
                  from: "export const COVER_FAILED_LINE",
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "new-game",
      title: "Someone opens a game that is in no collection here",
      startedBy: "A user, who follows a link to a game nobody here has",
      tells: {
        routes: [
          "/g/[gId]",
          "/api/game-fetch/[gId]",
          "/api/game-fetch/[gId]/events",
        ],
        jobs: ["thing"],
      },
      steps: [
        {
          text: "The user's browser asks for the game. The website has never seen it, so the page says it is being fetched from BoardGameGeek.",
          signals: ["request", "saved data", "page"],
          proof: [
            {
              file: "apps/web/src/components/GameFetch/GameFetch.data.ts",
              from: "export const FETCHING_HEADING",
            },
            {
              file: "apps/web/src/components/GameSection/GameSection.component.tsx",
              from: "export async function GameSection({",
            },
          ],
        },
        {
          text: "The browser gets a pass from the bot check, the website checks it and adds a job for this one game.",
          signals: ["pass", "pass check", "new job"],
          proof: [
            {
              file: "apps/web/src/components/GameFetch/GameFetch.data.ts",
              from: "export async function startGameFetch({",
            },
            {
              file: "packages/collection-sync/src/requests/request-game.ts",
              from: "export async function requestGameFetch(",
            },
          ],
        },
        {
          text: "The sync worker takes the job, asks BoardGameGeek for the game and saves it.",
          signals: ["sync job", "game data", "games"],
          proof: [
            {
              file: "packages/collection-sync/src/sync/collection-sync-service.ts",
              from: "async runThingJob(",
            },
          ],
        },
        {
          text: "The waiting page is told that the game has arrived, and turns into the game's page.",
          signals: ["change", "live update"],
          proof: [
            {
              file: "packages/collection-sync/src/sync/collection-sync-service.ts",
              from: "async #announceGames(",
            },
            {
              file: "apps/web/src/components/GameFetch/GameFetch.hooks.ts",
              from: "function useArrival({",
            },
          ],
        },
      ],
      cases: [
        {
          id: "bot-check-fails",
          when: "The bot check gives no pass",
          after: 1,
          steps: [
            {
              text: "Nothing is fetched. The page says so and shows a button, “Verify and try again”. The user presses it, and the bot check looks once more.",
              signals: ["pass"],
              boxes: ["botCheck"],
              proof: [
                {
                  file: "apps/web/src/components/GameFetch/GameFetch.data.ts",
                  from: 'if (result.refusal === "verify_failed") {',
                },
              ],
            },
          ],
        },
        {
          id: "does-not-wait",
          when: "The user doesn't want to wait",
          after: 2,
          steps: [
            {
              text: "A link on the waiting page leads to the game on BoardGameGeek. The fetch goes on, so the game is here the next time.",
              signals: ["sync job", "game data", "games"],
              proof: [
                {
                  file: "apps/web/src/components/GameFetch/GameFetch.data.ts",
                  from: "function bggLink(",
                },
                {
                  file: "packages/collection-sync/src/sync/collection-sync-service.ts",
                  from: "async runThingJob(",
                },
              ],
            },
          ],
        },
        {
          id: "no-such-game",
          when: "The link is wrong, and BoardGameGeek has no such board game",
          after: 2,
          steps: [
            {
              text: "The sync worker saves that there is no such board game, so the question isn't asked again soon.",
              signals: ["sync job", "game data", "games"],
              proof: [
                {
                  file: "packages/collection-sync/src/sync/collection-sync-service.ts",
                  from: "export function marksOfAnswer({",
                },
                {
                  file: "packages/collection-sync/src/requests/freshness.ts",
                  from: "export const GAME_MARK_MAX_AGE_SECONDS",
                },
              ],
            },
            {
              text: "The page says so. If the number in the link belongs to something else on BoardGameGeek, such as a set of dice, the page links to it there.",
              signals: ["change", "live update"],
              proof: [
                {
                  file: "apps/web/src/components/GameFetch/GameFetch.data.ts",
                  from: 'if (status.state === "not_found") {',
                },
              ],
            },
          ],
        },
        {
          id: "bgg-down",
          when: "BoardGameGeek is down or its answer can't be used",
          after: 2,
          steps: [
            {
              text: "The sync worker gives up, mostly after a few tries, and makes a note of it in the database.",
              signals: ["sync job", "games"],
              boxes: ["bgg"],
              proof: [
                {
                  file: "packages/collection-sync/src/sync/collection-sync-service.ts",
                  from: "async #markSpent({",
                },
              ],
            },
            {
              text: "The page asks the user to try again in about an hour, and opening it sooner starts no new fetch.",
              signals: ["change", "live update"],
              proof: [
                {
                  file: "apps/web/src/components/GameFetch/GameFetch.data.ts",
                  from: 'if (status.state === "unavailable") {',
                },
                {
                  file: "packages/collection-sync/src/requests/request-game.ts",
                  from: "function answerOfMark(",
                },
              ],
            },
          ],
        },
        {
          id: "busy",
          when: "The site, or the user's connection, has reached its limit for single games, waiting now or asked for within the hour",
          after: 1,
          steps: [
            {
              text: "The website adds no job, and the page tells the user it is busy and to try again in a few minutes.",
              signals: ["pass check", "page"],
              proof: [
                {
                  file: "packages/collection-sync/src/requests/caps.ts",
                  from: "export async function checkGameFetchCaps(",
                },
                {
                  file: "apps/web/src/components/GameFetch/GameFetch.data.ts",
                  from: 'if (result.refusal === "busy") {',
                },
              ],
            },
          ],
        },
      ],
    },
    {
      id: "new-cover",
      title: "A new game gets its cover",
      startedBy: "The sync worker, when it saves a game with a new cover",
      tells: { routes: ["/api/cover/[gId]/events"], jobs: ["image"] },
      steps: [
        {
          text: "The sync worker has just saved a game and adds a job for its cover. The user already sees the box, with a plain front.",
          signals: ["new cover job"],
          boxes: ["browser"],
          proof: [
            {
              file: "packages/collection-sync/src/sync/collection-sync-service.ts",
              from: "async #queueImages({",
            },
            {
              file: "apps/web/src/lib/game/game-view.ts",
              from: "export function chooseFront({",
            },
          ],
        },
        {
          text: "The image processor takes the job and downloads the original picture from BoardGameGeek.",
          signals: ["cover job", "original cover"],
          proof: [
            {
              file: "apps/image-processor/src/download-source.ts",
              from: "export async function downloadSource({",
            },
          ],
        },
        {
          text: "It makes the picture in three sizes and takes the colours for the sides of the box from it.",
          boxes: ["imageProcessor"],
          proof: [
            {
              file: "packages/image-pipeline/src/process-cover.ts",
              from: "export async function processCover({",
            },
          ],
        },
        {
          text: "It puts the pictures in the cover storage and notes in the database that they are ready.",
          signals: ["finished cover", "cover record"],
          proof: [
            {
              file: "apps/image-processor/src/worker.ts",
              from: "async #storeSizes({",
            },
            {
              file: "packages/db/src/repositories/image-assets.ts",
              from: "export async function saveImageAssets(",
            },
          ],
        },
        {
          text: "The user's open page is told, loads the cover, and shows it on the box.",
          signals: ["change", "live update", "cover"],
          proof: [
            {
              file: "apps/image-processor/src/worker.ts",
              from: "async #announce(",
            },
            {
              file: "apps/web/src/app/api/cover/[gId]/events/route.ts",
              from: "export async function GET(",
            },
          ],
        },
      ],
      cases: [
        {
          id: "no-cover-yet",
          when: "The cover takes longer than two minutes, or can't be made",
          after: 1,
          steps: [
            {
              text: "The user's page writes the game's name on the plain front, so they can tell which game it is.",
              boxes: ["browser"],
              proof: [
                {
                  file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.constants.ts",
                  from: "export const COVER_WAIT_MS",
                },
              ],
            },
            {
              text: "If the picture could not be downloaded, the image processor tries a few more times, and then once every night.",
              signals: ["cover job", "original cover"],
              proof: [
                {
                  file: "packages/jobs/src/image-job.ts",
                  from: "export const IMAGE_JOB = defineJob({",
                },
                {
                  file: "packages/jobs/src/image-job.ts",
                  from: "export function retryFailedImageJobs(",
                },
              ],
            },
            {
              text: "Once the cover is made, the next visit shows it. During the first tries, an open page waits ten minutes for it, and again when the user comes back.",
              signals: ["finished cover", "cover record", "cover"],
              proof: [
                {
                  file: "apps/web/src/lib/live/covers-wait.ts",
                  from: "export function useCoversWait({",
                },
                {
                  file: "apps/web/src/lib/live/covers-wait.ts",
                  from: "export const COVERS_WAIT_MS",
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};
