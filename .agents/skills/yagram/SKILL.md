---
name: yagram
upstream: themetalfleece/yagram
description: >-
  How to write and keep true a system map made with the yagram package: a
  page that draws the running system with every flow and its cases, and the
  codebase it is made of. Read when asked to set up, generate, run or update
  the map, to answer how the system or a part of it works, to show what a
  branch or a pull request changes in it, or for /yagram, when `yagram check`
  or `yagram due` fails, and before editing the map, its config, its
  descriptions or its look. An ordinary change to the code needs only what the
  check asks for.
---

# The system map

Installed by `yagram skill`, which overwrites this file and those beside it, and kept at the package's version by the check. Put what is particular to this repository in a skill or a document of its own. Four parts that only some work needs are files beside this one, named below where they are due. When one is missing, `yagram skill` writes it.

The map is one page, for people new to the project. It draws the running system, with flows a reader steps through and the cases in which each goes differently, and the codebase. It says what a part does and why, in plain words, and leaves the detail to the project's own documents.

**Keep it true in two ways, and don't spend more on it than that:**

- **With each change, only what the check asks for.** `yagram check` is quick and needs no agent. It names a new job with no description, or a deleted page the map still shows. Fix those in the same change. Don't reread the map for a fix, a refactoring or a small feature. The one exception is a change that you know makes a flow untrue, because it adds, removes or reorders what a user can do or goes through: correct that flow too.
- **About once a month, the sentences.** `yagram due` lists what changed since somebody last read the map against the code, and fails when that is over a month ago. Then `/yagram update` reads it all once, for every change since.

| Where                         | Holds                                                                   |
| ----------------------------- | ----------------------------------------------------------------------- |
| `map.config.ts`               | What the map shows, and where each kind of thing is found               |
| `descriptions/`               | What each thing is for: a file for each kind, by the names the code has |
| `flows.ts`, `system.ts`       | The flows and their cases, the boxes and the arrows                     |
| `tour.ts`                     | The guided tour, which teaches the system from nothing                  |
| Workspaces' manifests         | What each workspace is for, as its `description`                        |
| `theme.css`, `components.tsx` | The repository's own look, when the config names them                   |

The map describes the whole git repository, unless the config's `root` names a folder of it. Its own folder is `docs/system-map` unless the scripts in `package.json` name another.

| Command                      | Does                                                                                              |
| ---------------------------- | ------------------------------------------------------------------------------------------------- |
| `yagram check`               | Fails when the map and the code differ. For CI                                                    |
| `yagram due`                 | Lists what changed since the map was last read, and the sentences it touches. Fails after a month |
| `yagram dev`                 | Serves the page, following edits                                                                  |
| `yagram build`               | Builds the page, to put on any static host                                                        |
| `yagram diff --compare main` | Prints what changed in the map since the branch left `main`, as Markdown                          |
| `yagram skill`               | Updates this skill, after the package was updated. Not needed otherwise                           |

The page of `yagram dev` has a bar for questions, which starts an agent of its own. When you are asked, answer as below.

Each takes the map's folder last. `dev` and `build` take `--compare <branch>`, to open on what changed. `build` takes `--single-file`, for a page that opens without a server, and `--out <folder>`.

## When asked for `/yagram`, or `$yagram` in Codex

What follows the name says what to do. With nothing after it, look for `map.config.ts` and take one of these two:

**There is no map: set it up, then write it.**

1. **Read [starting.md](starting.md), beside this file**, and install the package at an exact version as it says.
2. **Run `yagram init`** through that package manager (`npx`, `pnpm exec`), as `yagram init .` where step 1 says so. It writes a starter map and this skill. Git must ignore `node_modules`.
3. **Follow "Starting a map"** to its end, to the look and the wiring. The starter's boxes and flows are placeholders: none of them stays.
4. **Tell the user** what the map covers, what you were unsure of, and the commands to run it and check it. On a branch that others' work can overtake, add what step 4 below says of a squash.

**There is a map, or the word is `update`: bring it up to date.** Unless it is still the starter, with only the boxes Browser and App and the flow "A user opens a page": then nobody has written the map yet, so go on from step 3 above.

1. Run `yagram check` and fix what it names.
2. On a branch, take in the main branch first: what it doesn't have, you can't read. Then run `yagram due` for the files that changed since the date in the config's `reviewed`. With no such date, nobody noted when it was last read, so read all of the map against the code. It also names each sentence whose code changed, and each flow when something it `tells` did: read every one of those against its code first. Then read what else changed in the files, and leave out what no reader of the map would notice, such as tests and refactorings. When it says that some steps, boxes or facts name no code, give a `proof` to those you read.
3. Correct what that made untrue, as "What the check finds, and what it cannot" says. Whatever a user can newly do gets its place in a flow, as "Finding every flow" says. Of the rest, add a flow or a case only for what an operator would notice.
4. Set `reviewed` to today, also when nothing had to change. It counts days: after a second review on one day, `yagram due` still lists what changed between the two until a later day's review. When the branch will be squashed or rebased, tell the user to take in the main branch once more just before that and to have you read what `yagram due` lists then: afterwards, others' work of up to that day counts as read.
5. Say what you changed, and what you left.

**The word is `upgrade`: get the newest version of the package.**

1. Note the version that `yagram --version` prints, then install the latest one, exact, the way the repository has it now. pnpm and Yarn may hold a version back on its first day: then say so, and leave it for tomorrow.
2. Run `yagram skill`, and read this file again: it may have changed, as may those beside it.
3. Read `CHANGELOG.md` in the installed package, from the version you noted, and do what it asks of a map.
4. Run `yagram check` and fix what it names.
5. Tell the user what is new for them. The sentences need no rereading for this, so leave `reviewed` as it is.

**What follows is a question**, such as `/yagram what happens when a payment fails?`: answer it, as "Answering a question" says.

**What follows is a pull request, a branch, or "what changed"**: show the changes, as "Showing what changed" says.

## Starting a map

What to read, what to draw, in which order to write it, and how to wire it in. **Read [starting.md](starting.md), beside this file, when the repository has no map, or still has the starter.** For a map that somebody has written, it is of no use.

**Where the code and a document disagree, the map tells what the code does**, and you tell the user. The same goes for a bug you come across: name it, and leave it.

## The config

Files of the map import each other with a `.js` ending, as in `"./flows.js"`, though they are `.ts` files: a build such as Next.js refuses the other.

`map.config.ts` exports `defineMap({ ... })`. **Every field is documented in the package's `src/config/map.types.ts`: read it before you write a config.** A `system` and a `codebase` each take `sections`. Each is a page of its own, and their tabs at the top keep the order you write them in:

| `kind`       | Shows                                               | Takes                                                                                                |
| ------------ | --------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `catalog`    | What a source finds, each with its description      | `id`, `noun`, `title`, `source`, `show`, `descriptions` or `groups`, and maybe `isTold` and `fields` |
| `diagram`    | A process, a life cycle, a data model or a sequence | `id`, `title`, `diagram`, and maybe `steps`                                                          |
| `workspaces` | The workspaces, and arrows to what each imports     | `title`, `source`, and maybe a `layout`                                                              |
| `facts`      | Short facts under their values, such as limits      | `title` and `facts`                                                                                  |
| `places`     | Paths and what they hold. A path that is gone fails | `title` and `places`                                                                                 |

```ts
{
  kind: "catalog",
  id: "jobs",
  noun: "job",
  title: "Jobs",
  source: namedCalls({ callee: "defineJob" }),
  isTold: true,
  descriptions: JOBS,
  fields: [{ name: "when", says: "when it runs" }],
  show: { as: "table", columns: ["Job", "When", "What it does"] },
}
```

A repository that is a single package has no workspaces to draw. Show its parts as a catalog instead, such as `codeFolders({ folder: "src" })` for the folders of `src` and what each imports, with `places` for the rest. The check fails on imports that start with an alias no `tsconfig.json` or `package.json` explains, and names them all. Give each its folder from the repository's root, or `null` when it stands for none of them, as a framework's own modules do: `aliases: { "@": "apps/web/src", "$app": null }`. With several applications that each have the alias, give a list with the folder of each. What the message suggests is a guess from which files are there: compare it with the bundler's config before you take it, since a wrong folder draws false arrows and a wrong `null` leaves some out. An import of the folder's own index, such as `from "@/components"`, names no single thing, so it has no arrow. Nor has a function that a framework imports by itself, as Nuxt does those of `composables`: a source of your own can find it by its name.

## Diagrams

States, a data model, a decision or who talks to whom are drawn from their parts and arrows alone, without places, and held to the code. **Read [diagrams.md](diagrams.md), beside this file, before you add or change a diagram.** For a word on one, its `label`, `title` and arrow texts are plain sentences like any other.

## Describing the codebase

**What one thing is for is written in the map's files, never in the code.** Its name and its links to others are read from the code, so nobody writes them. Each catalog has a file in `descriptions/`:

```ts
import type { Descriptions } from "yagram";

export const JOBS: Descriptions = {
  "daily-summary": {
    text: "Emails each user what happened that day.",
    when: "Daily, 03:00",
  },
  "clean-up": { text: "Deletes orders older than a year.", when: "Sundays" },
};
```

- **The key is the name the source gives the thing**, which the check's messages show: `/orders/[id]`, `clean-up`, `BasketButton`.
- **The value is a sentence**, or an object with the sentence as `text` and a value for each of the catalog's `fields`.
- **Groups** take the place of `descriptions` where a catalog is long: `groups: [{ title: "Night", descriptions: { ... } }]`. The page keeps their order. Each thing stands in one, with a text there, which goes before the one its source gives.
- **Say what it is for, to someone who will not open it.** How it works stays in the code's own comments. Read the code before you write the sentence.

## Sources

A source finds the things of one kind in the code: workspaces, crates, Go packages, folders and what they import, calls of a function, documents. The package has nine, and a map can have its own for a framework or another language. **Read [sources.md](sources.md), beside this file, before you choose, write or change one**, or when the check says that a source cannot read something.

## What the check finds, and what it cannot

- a thing with no description, one described twice, one that lacks a field, and a description of something that is gone;
- two things of one name in a list, and one that uses or imports something its source does not find;
- a setting the config does not know, such as a misspelled one;
- a workspace with no description, or with no place when there is a `layout`;
- a place, library, signal or box that is named and does not exist, and boxes that overlap or leave their drawing;
- a flow or a case that cannot be played: no steps, a step that lights nothing up, two with one `id`;
- a flow, a case, a step or a tour that is too long to follow;
- an outside service that the code uses and no box, arrow or flow names, such as Stripe or Sentry. It knows some thirty, by the package or the address of the API, so look for others yourself;
- everything held to the flows that no flow tells, and everything a flow tells that is gone;
- a diagram whose parts are not the ones in the code's list, or that names something gone;
- a line that a step, a box, an arrow or a part shows and that is gone.

A map that is still the starter fails too, since it is about nobody's system. An outside service that is no part of the system, such as one that only a script calls, goes in the system's `outside`, with the reason.

Fix what it names. Never loosen the config to pass, and never name a thing in a flow's `tells` when the flow doesn't tell it: the check trusts the name. What no flow should tell goes in `untold`, with the reason, and with its `list` when another list has the same name.

It cannot read meaning, nor tell whether a sentence is clear. **When you bring the map up to date, reread the right column for each change in the left one**:

| The change                                             | Reread                                                                     |
| ------------------------------------------------------ | -------------------------------------------------------------------------- |
| The steps of anything, or a way it is refused or fails | That flow and its cases                                                    |
| How the project is released or run                     | The flows an operator starts                                               |
| A schedule, a priority, a limit, a timeout             | The description of what it governs, then search the map for the old number |
| What moves a thing from one state to another           | The arrows of its diagram, which the check does not compare                |
| What a service does, or why it is there                | Its box's `details`, and its step of the tour                              |
| A new service, or data that takes a new path           | A box and its arrows, and the flows it takes part in                       |
| What one thing is for                                  | Its description, in the map or in its manifest                             |

Read the code before writing a number or an order of steps: an old sentence of the map is no source.

## Writing so that people follow

The tour and the flows are why anyone opens the map. Write them the way you would explain the system to a new colleague at a whiteboard: in whole sentences, about people and things they can picture, and with nothing they don't need yet. **Read this before you write a sentence of the map, and again before you call it finished.**

- **Say who does what.** Every sentence has someone or something in it that acts: "The worker downloads the photo". Not "The photo is fetched", which hides who, and not "It takes what is there", which hides everything.
- **Call a part by the word people already use for it**, and use that one name in its box, in the tour and in every step. Plain is not childish: write "Analytics", not "Visit counter", and "Database", not "Where things are kept". A clever name, such as "The brain" for a scheduler, has to be explained before it explains anything. An arrow says what moves or what is done: "photos", "asks for a job".
- **Follow one user from start to end.** "A user uploads a photo" is easier to follow than "users" and "resources". Write "a user" at first, then "the user" and "they", or the word the product has, such as "a buyer" when there are sellers too. Never make up a person with a name. Keep to one example through the tour, and let each flow start from something somebody did.
- **Make each step follow from the last.** What one step ends with, the next begins with: the app puts a job in the queue, then the worker takes that job. A reader who sees only a list of facts has to find the story alone.
- **Give the reason where a reader would ask for it**, right there: "Resizing takes ten seconds, so the app leaves it to a worker and answers at once." Where nobody would ask, give none.
- **Say what it means to a person.** "The visitor waits up to a minute" before "the job is retried 3 times". A number is worth its place when it changes what someone sees, pays or decides. Check that the numbers of one story agree with each other.
- **Leave the machinery out.** Locks, transactions, cache keys, retries and the names of functions belong in the code, which a step can show with `code`. Keep one in a sentence only when the step makes no sense without it.
- **No slogans.** A title says what happens or why the part is there: "Photos are resized in the background", not "Speed without the wait". No words that praise, such as powerful or seamless, no "not just this, but that", and no third item added for the sound of it. End a flow on the fact, such as "The user sees the photo", and not on a flourish.
- **Light up what the sentence names.** A step about the worker that lights the arrow of the browser makes the reader doubt both. When a sentence says that something passes, no arrow called "error" moves.
- **Promise no more than the code does.** "The app checks that the file is a picture" is true. "No bad file ever gets in" is not.
- **Explain a word the first time**, in the same sentence, or use a plainer one. People open a flow without the tour, so each flow explains its own. The names of products, such as Redis, need a few words on what they do here.

| Instead of                                                            | Write                                                                               |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| It is enqueued, and the result is stored once processed.              | The app adds the photo to a queue. A worker resizes it and saves the small version. |
| The gatekeeper verifies the claims.                                   | The app checks that the user is signed in.                                          |
| In one transaction: check limits, insert the row, add a `resize` job. | The app checks that the user has room left, then saves the photo.                   |
| Resilience built in                                                   | What happens when the storage is down                                               |
| The upload fails with a 507 when the quota is exceeded.               | The user's storage is full, so the app refuses the photo and offers a bigger plan.  |

**Say less than you know.** You have read all of the code, and the reader wants what helps them understand it. The check fails on more than 8 steps or 8 cases in a flow, 200 letters in a step, 10 steps in the tour and 280 letters in one of those. Most should be well under: four or five steps, one or two sentences each. Shorten by leaving things out, never by squeezing words out of a sentence until it reads like a telegram.

**Then have it read by someone who knows nothing.** Copy the tour, the flows and the boxes to an empty folder, and give a fresh agent this:

> Read these files and nothing else. They are the texts of a page that explains a system. Read them once as a developer in their first week, and once as someone who doesn't code. Tell the story of the tour and of each flow back in your own words. Then list, with the exact words: each sentence you read twice, each word nobody explained or part with two names, each contradiction, each question left open, what you didn't need, what sounds like a slogan, and each step whose words don't fit the arrows and boxes it lights up. Say what reads well too, and invent no problems.

Rewrite what it stumbled on, and check each new sentence against the code.

## Finding every flow

The check cannot know of a flow or a case that nobody wrote down. Look for them when you start a map, when you bring one up to date after a new feature, and when asked whether the map is complete:

1. **Who can start something?** A user, a crawler, a schedule, a release, the operator, another service that calls in.
2. **What can they do?** Every control on every screen, every address, every command, every handler, every script and guide.
3. **How can each step go differently?** Read its code for refusals, limits, timeouts and `catch`es, and for the types that name its outcomes: each is a case or belongs to the usual path. Then ask of each step: what if it is slow, refused, repeated, already under way, half done, or the other side is down? What if the user leaves, or is offline?
4. **Have it read by someone else.** Give a fresh agent the specs, the code and the flows, and ask for flows and cases that are missing or wrong, each with the file that shows it. Check each answer in the code before you write it.

**The flows tell everything a user can start, without exception.** That is what people open them for. Anything missing reads as "it can't do that".

- **List it before you write.** Go through the screens one by one, and the menus, the dialogs and the keys. Write down each address a user can open, each thing they can press, type, choose, drag or share, and what their browser does for them unasked, such as saving a draft or working offline. For a program without screens, that is each command, each option that changes what happens, each endpoint and each event a client can send.
- **Then give each a place**: a flow, a step or a case. What reaches the server, saves something or takes time has a flow of its own. Small things that only change what is on the screen share one, by what the user is after: "A user looks for one game" tells the search, the filters and the order, and "A user changes how the page looks" the colours and the size.
- **Say what each does and where it goes**: whether anything is sent, what is remembered, and whether a link to it shows the same to someone else. "It all happens in the browser" is an answer too.
- **Put these flows first**, in groups named by what a user is doing. What the schedules and the operator start comes after.
- **Hold them to the code**: `isTold` on every catalog of addresses, commands and events. A page of plain text gets a flow or a case as well. `untold` is only for what no user can start. Where the code lists the actions, such as the names of its analytics events, a source over that list with `isTold` keeps the flows complete.
- **Compare at the end**: each line of your list, with the flow that tells it. Give the user the ones you could not place.

**The ways it can go differently are another matter: finding is not telling.** Look for all of them, then tell a case only when a user or an operator would notice it, and would want to know why. Two that end alike are one case: "The bank is down" and "The bank takes too long" both end with the order kept for later, so write "The bank doesn't answer". Leave the rest to the code. Order the cases by how often they happen, and the flows by what a newcomer asks first.

## Adding a flow or a case

- **A flow** has an `id` for its address, a title, who starts it ("A user, who opens a link", "A schedule, every night"), its steps, and what it `tells`, by the id of the catalog or the `told` list: `tells: { routes: ["/orders/[id]"], specs: ["orders 3"] }`. Name things as the code does.
- **A case** goes in its flow: `when` it happens, how many steps come `after` which it leaves the usual path, and what happens instead. Its last step says how it ends. What another flow already tells gets one sentence that names that flow.
- **A step names the signals that move in it, in the order they do**, and those arrows and their boxes light up. Shown as a sequence, the first arrow gets the step's sentence. Work inside a box, with nothing moving, names the box in `boxes`.
- **`code` on a step shows the lines it was read from**: `{ file, from, lines }`. `from` is text of the first line to show, found once in the file, so the excerpt survives a move, and `lines` is 1 unless given, and 40 at most. Never show a secret. Use it where a reader would ask "where is that?", not on every step.
- **`proof` ties a sentence to the code that makes it true**, and the page doesn't show it: `proof: [{ file, from }]`, on every step of a flow, box and fact, and on an arrow that says more than who talks to whom. A step of the tour and a part of a diagram take `code` instead, which shows it too. `from` is text of the line a function, a class, a setting or a heading starts on, found once in the file, and all of that part counts. A property holds only itself, so a sentence on a whole route or job in a list takes a proof for each property it rests on. A link in the middle of a chain of calls, such as `.limit(50)`, mostly holds only itself too, so for a query name its function or the line the statement starts on. When one changes, `yagram due` and `yagram diff` name the sentence.
  - Read the code before you name it. If it doesn't say what the sentence says, the sentence is wrong.
  - Name what decides it: for "It tries three times", where the three is. One or two are enough.
  - Name a whole file, without `from`, only when all of it is about the sentence. A large one changes for other reasons, and a list that cries wolf is not read.
  - A step whose `code` starts on the definition itself needs no `proof` of the same.
  - A migration never changes once it ran. When a later one replaces a function or a limit, no proof on the old one tells you, so read each new migration `yagram due` lists, and name the newest.
- **Write it for someone who never opens the code.** A title is what a person or a schedule does, a case is what is different this time, and the last step is what a customer or an operator ends up with. Names of the code go between backticks, where they help an engineer find the place, and no sentence needs them to be understood.
- **Something new between two boxes is a new signal**, on an arrow in `connections`. A step lights every arrow of a signal it names, so two arrows share one only where one move takes both, such as a letter that goes through a third box. Two boxes that both read the database have `site-read` and `worker-read`.
- Each has an address to link to: `#flow/order` and `#flow/order/sold-out`. Renaming an `id` breaks links to it.
- **When there are many**, give each group of flows a file of its own.

## The guided tour

The tab "Guided tour" builds the system's drawing up from nothing, for a reader who knows none of it. Without a `tour` in `system`, it adds one box at a time with the box's `details`. Write one as soon as the map is more than a start:

- **Each step is a need, then the part that meets it**: "Resizing a photo takes ten seconds, and the user should not wait for it. So the app puts the photo in a queue, and a worker takes it from there." What a part is made of is in its `technical`.
- **Start with what the reader sees**, such as a browser that asks for a page. Then add one to three boxes a step, each joined to something already there. Six to ten steps are enough. What the system could run without, such as monitoring, comes last, in one step.
- **An arrow comes with the later of its boxes.** Name it in `signals` of a later step when it needs a story of its own, such as live updates between boxes that are already there.
- **`flow` leads to where it can be seen at work.** Give one wherever a flow or a case shows just that. It names either, and not a step. `code` names lines, as on a step.
- **It is one story.** Follow the same user and the same thing all the way, and join each step to the one before it. No step may lean on a part or a word that has not come yet. Tell it in the order in which it would happen to them.
- The check fails when a box is in no step, or in two. A new box needs a step, and a part whose reason changed needs its step reread. Its address is `#tour`, and `#tour:3` for its third step.

## Answering a question

For a question, this section is all you need of this file.

1. **Start from the map**: find the flow, the case and the boxes it is about.
2. **Confirm it in the code** before you answer, since the map can be wrong and the code cannot.
3. **Answer in the chat**: a sentence or two that stand alone, then the reasons, with the files that show them. "It depends" is no answer: say on what. Say what you could not see in the code.
4. **Answer in the words of whoever asks.** A question about customers, money, rules, risk or plans is a business question: say what a person sees, waits for or loses, and leave the names of files and tables out. Read the project's documents too, and say when only they tell something. For what a change would take, name what is there, what would change and what has to be decided, without days or prices. Say what no repository can tell, and who could.
5. **Say where the map tells it**, by address: a flow or case, `#flow/order/sold-out`, one step, `#flow/order:3`, or a diagram, `#diagram/order-states`.
6. **To have it drawn, point the user to the bar** at the top of the page that `yagram dev` serves. Asked there, the same question is played on the drawing they look at, or gets a page with diagrams. They can ask follow-ups on the answer there. It lasts as long as their browser tab and that server.
7. **When the map lacked the answer or had it wrong, offer to correct the map**: a flow, a case, a diagram or a sentence, whichever would have told it. That is also how an answer is kept for everyone. Change nothing in it before the user agrees.

## Showing what changed

`yagram diff --compare main` compares the working tree's map with the one where the branch left `main`, and prints what is new, different and gone. `yagram dev --compare main` shows the same on the page, with the changed boxes and arrows marked on the drawing. Neither touches the git index or the working tree.

- **"Read these again"** names each sentence whose `code` or `proof` changed while its words did not, and the flows whose route, job or document did. Read each against the code, and correct it or leave it. It sees only the code that is named, so a change elsewhere is yours to find.
- **Moving a box is no change**, nor is a new order of the same names. A new order of steps or messages is one.
- **A package of this repository that the config imports is today's in both versions**, so a change inside it does not show.
- **In a pull request's description**, use the printed Markdown when the user asks for it.

## The page's look

**The page looks like the project it maps, and holds no look of its own.** Its components, tokens and fonts are the project's, set in `theme.css` and `components.tsx`. **Read [look.md](look.md), beside this file, when you start a map, and before you change either of the two.** It says where a project keeps its look, and how the map takes it.

## Text and places

- Text between backticks shows as code in a text, a detail or a description. A title shows them as they are. Nothing else is markup.
- **No counts that go stale.** `{count:tables}` in a box's `summary`, `details` or `technical` is how many entries that catalog has.
- **A box's `kind` puts an icon on it**, with a key under the drawing, so a reader tells a database from a program at a glance: `person`, `browser`, `app`, `worker`, `database`, `queue`, `files` or `service`. Give every box one. A `service` is what another company or team runs, whatever it is inside.
- **A box tells two readers.** `summary` and `details` are for everyone, without the technology. `technical` is for an engineer who presses the box: what it is built with, such as "Postgres 19, through Drizzle", where its code is, how the others reach it, and what limits it. Three to five short lines, each read from the code. Name a version only where it matters, at most the major one. Give every box some, but a person, and no address, port or name of a server that should stay private.
- **Boxes need no places**: without any, the package arranges the system's drawing too, with a zone around each `group`. Look at the result. A long row makes for small letters: `direction: "down"` may suit it better. Past about six boxes it mostly reads better in places you choose, in rows and columns with room for a label between. Then write them for every box: `box` is in the drawing's own units, out of its `size`. An arrow's `path` ends about 4 units short of the box it points at, and its label sits clear of other arrows. The check cannot see an arrow crossing a label.
- **Workspaces need none**: without a `layout` they are arranged in rows by what they import. Arrows go around the boxes in between. Write a `layout` when it reads badly all the same, and then every workspace needs a place in it, above what it imports.

## Before you finish

1. `yagram check`, then `yagram diff --compare main` for the flows to read again.
2. `yagram dev`, and look at both drawings, at a desktop's width and at a phone's, in the light and the dark scheme. Step through each flow and case you changed, and press each box you moved or added, and look at each diagram you touched: text must fit its box, and no label may sit on an arrow or another label.
3. `yagram build` when you changed the config, the theme or the components.
