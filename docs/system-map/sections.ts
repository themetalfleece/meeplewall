/** What stands under the drawing: the limits, and the diagrams of what a flow can't show. */
import type { DiagramSection, FactsSection } from "yagram";

export const LIMITS: FactsSection = {
  kind: "facts",
  title: "Limits",
  text: "The numbers behind what a user may wait for, and how long things are kept.",
  facts: [
    {
      value: "Every 2 seconds",
      description: "We ask BoardGameGeek for games at most this often.",
      proof: [
        {
          file: "apps/sync-worker/src/main.ts",
          from: "const XMLAPI_REQUESTS_PER_SECOND",
        },
      ],
    },
    {
      value: "1 day",
      description:
        "How old a saved collection may be before a visit fetches it again.",
      proof: [
        {
          file: "packages/collection-sync/src/requests/freshness.ts",
          from: "export const COLLECTION_MAX_AGE_SECONDS",
        },
      ],
    },
    {
      value: "1 minute",
      description:
        "The wait before the same collection can be refreshed again.",
      proof: [
        {
          file: "packages/collection-sync/src/requests/freshness.ts",
          from: "export const SYNC_THROTTLE_SECONDS",
        },
      ],
    },
    {
      value: "30 minutes",
      description:
        "How long BoardGameGeek may take to put a list together before the fetch gives up.",
      proof: [
        {
          file: "packages/collection-sync/src/requests/freshness.ts",
          from: "export const COLLECTION_BUILDING_LIMIT_SECONDS",
        },
      ],
    },
    {
      value: "30 days",
      description:
        "How old a game's saved details may be before the next fetch of a collection renews them.",
      proof: [
        {
          file: "packages/collection-sync/src/requests/freshness.ts",
          from: "export const GAME_MAX_AGE_SECONDS",
        },
      ],
    },
    {
      value: "10 an hour",
      description: "New names that one internet connection may ask for.",
      proof: [
        {
          file: "packages/collection-sync/src/requests/caps.ts",
          from: "export const IP_NEW_USERNAME_CAP",
        },
        {
          file: "packages/collection-sync/src/requests/caps.ts",
          from: "export const IP_CAP_WINDOW_SECONDS",
        },
      ],
    },
    {
      value: "50 collections",
      description:
        "Whose lists are being fetched, or wait for it, at once. Past that, new names are refused.",
      proof: [
        {
          file: "packages/collection-sync/src/requests/caps.ts",
          from: "export const SYNC_QUEUE_CAP",
        },
      ],
    },
    {
      value: "20 an hour",
      description:
        "Single games that one internet connection may ask for, with at most 5 waiting at once. All users together may ask for 120, with 30 waiting.",
      proof: [
        {
          file: "packages/collection-sync/src/requests/caps.ts",
          from: "export const IP_GAME_FETCH_HOURLY_CAP",
        },
        {
          file: "packages/collection-sync/src/requests/caps.ts",
          from: "export const GAME_FETCH_HOURLY_CAP",
        },
        {
          file: "packages/collection-sync/src/requests/caps.ts",
          from: "export const IP_GAME_FETCH_WAITING_CAP",
        },
        {
          file: "packages/collection-sync/src/requests/caps.ts",
          from: "export const GAME_FETCH_QUEUE_CAP",
        },
      ],
    },
    {
      value: "180 days",
      description:
        "How long a collection is kept after the last time someone opened it.",
      proof: [
        {
          file: "packages/collection-sync/src/maintenance/maintenance.ts",
          from: "export const USER_RETENTION_SECONDS",
        },
      ],
    },
    {
      value: "7 days",
      description:
        "How long a backup of the database is kept. The site owner's hosting makes one, outside this code.",
      proof: [
        { file: "docs/adr/0013-database-backups.md", from: "## Decision" },
      ],
    },
  ],
};

export const FETCH_DECISION: DiagramSection = {
  kind: "diagram",
  id: "when-to-fetch",
  title: "When a fetch starts",
  text: "What the site checks between someone opening a collection and a job in the queue. The saved copy, if there is one, shows all the while. The button “Refresh from BGG” skips the first question. A copy saved by an older version of the site is fetched again whatever its age. A name that is being fetched already, or that doesn't exist, gets no new job. Neither does a name that was asked for in the last minute: for that one, the page says when the user can ask again. When the database is too slow to answer, no fetch starts, and the page says the site is busy.",
  diagram: {
    kind: "graph",
    label:
      "A fetch starts when the saved copy is old or missing, the user is a person, and the queue has room",
    nodes: {
      visit: { title: "Someone opens a collection", shape: "start" },
      recent: {
        title: "Fetched in the last day?",
        shape: "decision",
        code: {
          file: "packages/collection-sync/src/requests/freshness.ts",
          from: "export const COLLECTION_MAX_AGE_SECONDS",
        },
      },
      person: {
        title: "Bot check passed?",
        shape: "decision",
        code: {
          file: "apps/web/src/lib/security/turnstile.ts",
          from: "export type TurnstileVerdict",
        },
      },
      room: {
        title: "Is there room for it?",
        summary: ["For new names: in the queue,", "and for this connection"],
        shape: "decision",
        code: {
          file: "packages/collection-sync/src/requests/caps.ts",
          from: "export async function checkSyncCaps(",
          lines: 24,
        },
      },
      nothing: { title: "The saved copy is enough", shape: "end" },
      verify: { title: "Asked to try again", shape: "end" },
      busy: { title: "“Busy, try again”", shape: "end" },
      fetch: {
        title: "The fetch is queued",
        names: { jobs: ["collection"] },
      },
    },
    arrows: [
      { from: "visit", to: "recent" },
      { from: "recent", to: "nothing", text: "yes" },
      { from: "recent", to: "person", text: "no" },
      { from: "person", to: "verify", text: "no" },
      { from: "person", to: "room", text: "yes" },
      { from: "room", to: "busy", text: "no" },
      { from: "room", to: "fetch", text: "yes" },
    ],
  },
};

export const FETCH_STATES: DiagramSection = {
  kind: "diagram",
  id: "fetch-states",
  title: "How a fetch ends",
  text: "The site keeps a log of these, and the page tells the user which one it is. If BoardGameGeek doesn't know the name, the fetch leaves no log, and any saved copy is deleted.",
  diagram: {
    kind: "graph",
    label: "A fetch runs until it succeeds or fails",
    matches: {
      file: "packages/db/src/schema/enums.ts",
      list: "collectionSyncStatus",
    },
    nodes: {
      asked: { title: "Added to the queue", shape: "start" },
      running: {
        title: "Running",
        summary: ["“20 of 60 games.”"],
        shape: "round",
      },
      succeeded: {
        title: "Succeeded",
        summary: ["Games no longer", "listed are gone"],
        shape: "round",
      },
      failed: {
        title: "Failed",
        summary: ["Nothing saved", "is lost"],
        shape: "round",
      },
    },
    arrows: [
      { from: "asked", to: "running" },
      { from: "running", to: "succeeded", text: "the last batch is saved" },
      { from: "running", to: "failed", text: "no usable answer" },
    ],
  },
};

export const BOX_SIZE: DiagramSection = {
  kind: "diagram",
  id: "box-size",
  title: "A box's size",
  text: "Decided each time a game is saved. The game's page says when the size is an estimate. The shape is decided then too: a tin, a tube or a bag when BoardGameGeek lists the game as one, and else a box. A shape set by hand stays.",
  diagram: {
    kind: "graph",
    label:
      "A size set by hand wins, then BoardGameGeek's own, then an estimate from the kind of game",
    matches: {
      file: "packages/db/src/schema/package-shape.ts",
      list: "BOX_SIZE_SOURCES",
    },
    nodes: {
      saved: { title: "A game is saved", shape: "start" },
      byHand: { title: "Set by hand?", shape: "decision" },
      listed: {
        title: "Size known?",
        summary: ["on BoardGameGeek"],
        shape: "decision",
      },
      manual: { title: "That size stays" },
      measured: {
        title: "The middle one",
        summary: ["of the sizes listed", "for its editions"],
      },
      estimated: {
        title: "An estimate",
        summary: ["from the kind of game", "and how complex it is"],
        code: {
          file: "packages/collection-sync/src/box-size/box-estimate.ts",
          from: "export function estimateBoxSize({",
          lines: 24,
        },
      },
    },
    arrows: [
      { from: "saved", to: "byHand" },
      { from: "byHand", to: "manual", text: "yes" },
      { from: "byHand", to: "listed", text: "no" },
      { from: "listed", to: "measured", text: "yes" },
      { from: "listed", to: "estimated", text: "no" },
    ],
  },
};

export const BOX_FRONT: DiagramSection = {
  kind: "diagram",
  id: "box-front",
  title: "A box's front",
  text: "What a game shows while it has no cover, and when it never gets one.",
  diagram: {
    kind: "graph",
    label:
      "The cover if there is a good one, a plain front while it is being made, and the game's name otherwise",
    nodes: {
      shown: { title: "A box is drawn", shape: "start" },
      ready: { title: "Is a finished cover saved?", shape: "decision" },
      large: {
        title: "Is it large enough?",
        summary: ["300 pixels or more"],
        shape: "decision",
        code: {
          file: "apps/web/src/lib/game/game-view.ts",
          from: "export const MIN_COVER_LONG_SIDE_PX",
        },
      },
      coming: {
        title: "Is one being made?",
        shape: "decision",
        code: {
          file: "apps/web/src/lib/game/game-view.ts",
          from: "export function chooseFront({",
          lines: 36,
        },
      },
      cover: { title: "The cover" },
      plain: { title: "A plain front" },
      card: { title: "The game's name", summary: ["on a single colour"] },
    },
    arrows: [
      { from: "shown", to: "ready" },
      { from: "ready", to: "large", text: "yes" },
      { from: "ready", to: "coming", text: "no" },
      { from: "large", to: "cover", text: "yes" },
      { from: "large", to: "card", text: "no" },
      { from: "coming", to: "plain", text: "yes" },
      { from: "coming", to: "card", text: "no" },
      {
        from: "plain",
        to: "card",
        text: "after 2 minutes",
        isLater: true,
        code: {
          file: "apps/web/src/components/GameBoxViewer/GameBoxViewer.constants.ts",
          from: "export const COVER_WAIT_MS",
        },
      },
    ],
  },
};
