/** The system map. The `yagram` skill says how to write it, and how to keep it true. */
import { defineMap } from "yagram";
import { namedCalls } from "yagram/sources/calls";
import { documents } from "yagram/sources/documents";
import { npmWorkspaces } from "yagram/sources/workspaces";
import { JOBS } from "./descriptions/jobs.ts";
import { ROUTE_GROUPS } from "./descriptions/routes.ts";
import { TABLE_GROUPS } from "./descriptions/tables.ts";
import { AROUND_THE_SITE_FLOWS } from "./flows/around-the-site.ts";
import { COLLECTION_FLOWS } from "./flows/collection.ts";
import { GAME_FLOWS } from "./flows/game.ts";
import { RUNNING_THE_SITE_FLOWS } from "./flows/running-the-site.ts";
import {
  BOX_FRONT,
  BOX_SIZE,
  FETCH_DECISION,
  FETCH_STATES,
  LIMITS,
} from "./sections.ts";
import { ROUTES } from "./sources/routes.ts";
import { TABLES } from "./sources/tables.ts";
import { CONNECTIONS, DRAWING_SIZE, SYSTEM_NODES, ZONES } from "./system.ts";
import { TOUR } from "./tour.ts";
import { WORKSPACE_LAYOUT, WORKSPACES_SIZE } from "./workspaces.ts";

export default defineMap({
  title: "How Meeplewall works",
  reviewed: "2026-12-26",
  intro:
    "Meeplewall shows the board games a person lists on BoardGameGeek as a wall of 3D boxes. The tour follows one user, from typing their name to seeing their games. After that, pick anything that happens on the site and step through it.",
  description:
    "What happens on Meeplewall, step by step, and the parts it is made of.",
  icon: "../../apps/web/src/app/icon.svg",
  theme: "theme.css",
  components: "components.ts",
  skills: [".agents/skills"],

  told: [
    {
      id: "guides",
      noun: "operator's guide",
      source: documents({ folder: "docs/ops" }),
    },
  ],

  system: {
    label:
      "A user's browser asks the website, which reads the database. Two workers fetch games and covers from BoardGameGeek.",
    size: DRAWING_SIZE,
    zones: ZONES,
    nodes: SYSTEM_NODES,
    connections: CONNECTIONS,
    tour: TOUR,
    flows: [
      COLLECTION_FLOWS,
      GAME_FLOWS,
      AROUND_THE_SITE_FLOWS,
      RUNNING_THE_SITE_FLOWS,
    ],
    searchHint: "refresh, cover, offline",
    sections: [LIMITS, FETCH_DECISION, FETCH_STATES, BOX_SIZE, BOX_FRONT],
  },

  codebase: {
    sections: [
      {
        kind: "workspaces",
        title: "The code",
        text: "Three programs, in apps, and the packages they share. Press one to see what it uses and what uses it.",
        source: npmWorkspaces(),
        first: "apps/web",
        layout: WORKSPACE_LAYOUT,
        size: WORKSPACES_SIZE,
      },
      {
        kind: "catalog",
        id: "routes",
        noun: "route",
        title: "Addresses",
        text: "The addresses the website answers, for people, for its own pages and for robots. Icons, preview pictures and the offline worker are left out.",
        source: ROUTES,
        isTold: true,
        groups: ROUTE_GROUPS,
        show: { as: "table", columns: ["Address", "For", "What it is"] },
      },
      {
        kind: "catalog",
        id: "jobs",
        noun: "job",
        title: "Jobs",
        text: "The work that goes through the queue. The image processor takes `image` and `cover-sweep`, and the sync worker the rest.",
        source: namedCalls({
          callee: "defineJob",
          isCode: (file) =>
            /^(apps|packages)\/.*\.ts$/.test(file) &&
            !file.endsWith(".test.ts") &&
            file !== "packages/jobs/src/queue.ts",
        }),
        isTold: true,
        descriptions: JOBS,
        fields: [{ name: "when", says: "when it runs" }],
        show: { as: "table", columns: ["Job", "When", "What it does"] },
      },
      {
        kind: "catalog",
        id: "tables",
        noun: "table",
        title: "Tables",
        text: "What the database holds. The queue keeps tables of its own beside these.",
        source: TABLES,
        groups: TABLE_GROUPS,
        show: { as: "table", columns: ["Table", "About", "What it holds"] },
      },
      {
        kind: "places",
        title: "Where to read on",
        places: [
          {
            path: "docs/specs",
            description: "What the site must do, behaviour by behaviour.",
          },
          {
            path: "docs/adr",
            description: "Why it is built this way, a decision to a page.",
          },
          {
            path: "docs/ops",
            description:
              "How to correct a box or remove a collection, with the commands.",
          },
          {
            path: ".agents/skills",
            description: "The rules of the code, by subject.",
          },
        ],
      },
    ],
  },
});
