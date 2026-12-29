/** Where each workspace stands in the drawing of the code, placed so no arrow crosses a box. */
import type { Size, WorkspaceLayout } from "yagram";

export const WORKSPACE_LAYOUT: WorkspaceLayout[] = [
  {
    path: "apps/web",
    summary: ["The website"],
    box: { x: 257, y: 8, width: 150, height: 76 },
  },
  {
    path: "packages/config",
    summary: ["Shared settings", "for TypeScript"],
    box: { x: 672, y: 8, width: 150, height: 76 },
  },
  {
    path: "docs/system-map",
    summary: ["This page"],
    box: { x: 838, y: 8, width: 150, height: 76 },
  },
  {
    path: "packages/live-updates",
    summary: ["Tells open pages", "what changed"],
    box: { x: 8, y: 178, width: 150, height: 76 },
  },
  {
    path: "apps/image-processor",
    summary: ["Makes the covers"],
    box: { x: 506, y: 178, width: 150, height: 76 },
  },
  {
    path: "apps/sync-worker",
    summary: ["Fetches games"],
    box: { x: 672, y: 178, width: 150, height: 76 },
  },
  {
    path: "packages/ui",
    summary: ["Buttons, fonts", "and colours"],
    box: { x: 838, y: 178, width: 150, height: 76 },
  },
  {
    path: "packages/image-pipeline",
    summary: ["Resizes one picture"],
    box: { x: 8, y: 348, width: 150, height: 76 },
  },
  {
    path: "packages/collection-sync",
    summary: ["The rules for", "fetching"],
    box: { x: 174, y: 348, width: 150, height: 76 },
  },
  {
    path: "packages/worker-runtime",
    summary: ["What both workers", "share"],
    box: { x: 838, y: 348, width: 150, height: 76 },
  },
  {
    path: "packages/db",
    summary: ["The tables and", "their queries"],
    box: { x: 506, y: 518, width: 150, height: 76 },
  },
  {
    path: "packages/error-report",
    summary: ["Takes names out", "of reports"],
    box: { x: 672, y: 518, width: 150, height: 76 },
  },
  {
    path: "packages/boardgamegeek",
    summary: ["Reads from", "BoardGameGeek"],
    box: { x: 91, y: 688, width: 150, height: 76 },
  },
  {
    path: "packages/jobs",
    summary: ["The job queue"],
    box: { x: 257, y: 688, width: 150, height: 76 },
  },
  {
    path: "packages/renderer",
    summary: ["Draws the boxes"],
    box: { x: 423, y: 688, width: 150, height: 76 },
  },
  {
    path: "packages/storage",
    summary: ["Saves cover files"],
    box: { x: 921, y: 688, width: 150, height: 76 },
  },
];

export const WORKSPACES_SIZE: Size = { width: 1080, height: 772 };
