import type { Descriptions } from "yagram";

/** What each job in the queue does, and when it is added. */
export const JOBS: Descriptions = {
  collection: {
    text: "Fetches one person's list of games and adds a `thing` job for the games that are missing or old.",
    when: "Someone opens or refreshes a collection",
  },
  thing: {
    text: "Fetches up to 20 games at once and saves them.",
    when: "A collection needs them, or someone opens a game that isn't saved",
  },
  "refresh-outdated-games": {
    text: "Fetches saved games again when a newer version of the site shows more about them.",
    when: "The sync worker starts, and every night",
  },
  "recompute-box-sizes": {
    text: "Works out the estimated box sizes again.",
    when: "The way of estimating changed, a correction was undone, or the last run didn't finish",
  },
  retention: {
    text: "Deletes collections nobody has opened for 180 days, and the log of fetches after 30 days.",
    when: "Every night, 03:17 UTC",
  },
  cleanup: {
    text: "Deletes names that turned out not to exist, the notes of what each connection asked for, and old notes of games that could not be fetched.",
    when: "Every hour",
  },
  "prune-jobs": {
    text: "Deletes what is left of failed jobs after a week, except for covers, which are tried again every night.",
    when: "Every night, 03:37 UTC",
  },
  image: {
    text: "Makes the three sizes of one game's cover and picks the colours of its box.",
    when: "A saved game has a new cover, or lacks a size of it",
  },
  "cover-sweep": {
    text: "Tries the covers that failed once more, and makes the medium size where it is missing.",
    when: "Every night, 04:47 UTC",
  },
};
