/** The guided tour: a user's first visit, told until every box has come in. */
import type { TourStep } from "yagram";

export const TOUR: TourStep[] = [
  {
    title: "A user wants to see their games",
    text: "A user keeps a list of 60 board games on BoardGameGeek, a site for board game fans, and would like to see them as 3D boxes on a wall. So they open Meeplewall and type their BoardGameGeek name. Their browser asks our website for the collection.",
    adds: ["browser", "website"],
  },
  {
    title: "The website looks in its database",
    text: "A collection that someone opened before is usually saved in the database, so it can be shown at once. This is the first time anyone asks for this one, so the website finds nothing.",
    adds: ["database"],
    flow: "first-visit",
  },
  {
    title: "The user shows they are not a robot",
    text: "The games have to come from BoardGameGeek, which only lets us ask so often. Automated programs could use up those turns, so only a person can start a fetch. The bot check looks at the user's browser and gives it a pass, usually unnoticed, and the website checks the pass.",
    adds: ["botCheck"],
    flow: "first-visit",
  },
  {
    title: "The sync worker fetches the games",
    text: "BoardGameGeek can take several minutes to put a big list together. The website doesn't wait for that. It adds a job to a queue, a list of work to do. A separate program, the sync worker, takes the job from there and asks BoardGameGeek for the user's games.",
    adds: ["queue", "syncWorker", "bgg"],
    flow: "first-visit",
  },
  {
    title: "The boxes appear as they arrive",
    text: "The sync worker saves the games a few at a time. Each time, the database tells the website, and the website tells the user's open page. The boxes appear without a reload.",
    signals: ["change", "live update"],
    flow: "first-visit",
  },
  {
    title: "Each box gets its cover",
    text: "The covers on BoardGameGeek come in every size, and many are too large for a page with 60 boxes. The image processor makes smaller copies and puts them in the cover storage. The user's browser loads them from there.",
    adds: ["imageProcessor", "coverStorage"],
    flow: "new-cover",
  },
  {
    title: "One person looks after it",
    text: "The site owner releases new versions and corrects a box that has the wrong size. If the user ever wants their collection taken off the site, the site owner is also the one who removes it.",
    adds: ["owner"],
    flow: "remove-collection",
  },
  {
    title: "The site owner sees visits and errors",
    text: "Analytics counts which pages people open. When something breaks, a report of it goes to a service that collects errors, with the user's name taken out.",
    adds: ["analytics", "errorReports"],
    flow: "something-breaks",
  },
];
