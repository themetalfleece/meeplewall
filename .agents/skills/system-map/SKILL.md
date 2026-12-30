---
name: system-map
description: >-
  What is particular to Meeplewall's interactive system map in docs/system-map:
  where its parts are, where each thing is described, and how it takes the
  design system's look. Read with `yagram` when `pnpm validate:map` or
  `pnpm map:due` fails, before editing the map, its descriptions or its look,
  and before updating the yagram package. An ordinary change needs only what
  the check asks for.
---

# Meeplewall's system map

**Read `yagram` first.** It is the package's own skill and holds the rules: how to describe the codebase, what the check finds and cannot, how to find every flow and its cases, and how to write them. This one says where things are here.

**An ordinary change fixes only what `pnpm validate:map` names**, and a flow you know it makes untrue. The sentences are read against the code about once a month, with `/yagram update`: `.github/workflows/map-due.yml` runs each week and fails when it is time. The map is `docs/system-map/`, made with the `yagram` package, and `.github/workflows/system-map.yml` publishes it to GitHub Pages when it changes on `main`. It leaves the detail to the specs and ADRs.

**It is one story, about a user** with 60 games on BoardGameGeek, whom the tour and most flows follow. Write "a user", then "the user" and "they": the map has no made-up people with names, and no "visitor". A new flow or case starts from what a user, a schedule or the site owner does, and says what they see at the end. Before you add a case, ask whether one of them would notice it: the map got 127 cases once, and nobody could read it.

| Command             | Does                                                                          |
| ------------------- | ----------------------------------------------------------------------------- |
| `pnpm validate:map` | The check. `pnpm validate`, CI and the pre-push hook run it                   |
| `pnpm map:dev`      | Serves the page, with a bar on every view for questions to your own agent. Nothing it answers is stored: what everyone should have becomes a flow, a case or a diagram. `--port 4180` picks the port |
| `pnpm map:due` | Lists what changed since the map was last read against the code, and fails after a month |
| `pnpm map:diff --compare main` | Prints what the branch changes in the map. CI puts it in a PR's summary, with the page to download |
| `pnpm map:build`    | Builds the page into `docs/system-map/dist`. CI runs it too                   |

| In `docs/system-map/`        | Holds                                                               |
| ---------------------------- | ------------------------------------------------------------------- |
| `map.config.ts`              | The sections of the page and the sources |
| `sources/`                   | What finds the addresses in `apps/web/src/app` and the tables in the newest snapshot of `packages/db` |
| `descriptions/` | What each table, job and route is for, a file for each kind |
| `flows/`                     | Every flow and its cases, a file for each group                     |
| `system.ts`                  | The running system's boxes, arrows and zones                        |
| `tour.ts` | The guided tour: each step a need, and the boxes that meet it. A new box needs a step |
| `sections.ts` | The limits, and the diagrams: when a fetch starts, how it ends, a box's size and its front |
| `workspaces.ts`              | Each workspace's place in the drawing, and its few words            |
| `theme.css`, `components.ts` | The design system's tokens and components, given to the page        |

## Where each thing is described

| A new       | Is described in                                                                                    |
| ----------- | -------------------------------------------------------------------------------------------------- |
| Table       | `descriptions/tables.ts`, under one of its groups                                                  |
| Job         | `descriptions/jobs.ts`, with what adds it, or its schedule, as `when`                               |
| Route       | `descriptions/routes.ts`, by its folder's path: `/u/[uId]`                                         |
| Workspace   | The `description` in its `package.json`. Its box is in `workspaces.ts`                                 |

**Nothing in the code points to these files.** The check asks for a new thing's entry and for a gone one's removal. What an entry says is reread once a month.

## What flows must tell

Every route, every job and every guide in `docs/ops`. A flow's `tells` names them: `routes: ["/u/[uId]"]`, `jobs: ["thing"]`, `guides: ["docs/ops/removal.md"]`. What no flow should tell goes in `untold` in `map.config.ts`, with the reason. The numbered behaviours of `docs/specs` are not held to the flows: there are over a hundred, and telling each made the map unreadable.

Beside what `yagram` says to reread when the map is brought up to date:

| The change                                                            | Reread                                                                    |
| --------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Deploy order, migrations, the data version                            | `flows/running-the-site.ts`                                               |
| A job's schedule, or what adds it                                     | Its entry in `descriptions/jobs.ts`, and "The site tidies up after itself" in `flows/running-the-site.ts` |
| A rate limit, a cap, an age at which data is fetched again or deleted | `LIMITS` in `sections.ts`, then search `docs/system-map` for the old number |
| Why a sync is started, joined or declined, or how it ends             | `sections.ts`, whose arrows the check does not compare                    |
| What a service does or is built with, a port, a cover size, where its code is | `system.ts`, that box's `details` and `technical` |

When you look for flows, start from every control of every page, every address, every handler in the `app` folder and `proxy.ts`, every script and guide, and the union types that name outcomes, such as `SyncRequest`.

## The page uses the design system

**The page is built from `packages/ui`, as the site is, and holds no look of its own.** Read `ui-primitives` before you change it.

- **`components.ts` gives it the design system's `Button`, `TextInput` and `Surface`.** When the page needs another building block, add it to `MapComponents` in the package, with a plain default there, update the package, and pass the design system's from here.
- **`theme.css` sets the page's `--map-` tokens to `--ds-` tokens**, never to a raw value. Two colours that must differ at a glance are two of the shelves' colours, each with its `--ds-on-shelf-` ink.
- **Something missing is added to `packages/ui`**, as a variant, a token or a component with its catalogue entry, and used from there.
- **Vite builds it, not Next**, so the page can use nothing of `packages/ui` that imports `next`, such as `Theme/fonts`. Fontsource's stylesheets declare the same two families instead, in the weights the type roles use.

## The package or the map

**What any repository would want goes in the package; what only Meeplewall needs goes in `docs/system-map`.** The package has its own repository, `themetalfleece/yagram`, usually checked out beside this one. Change it there, with a test, then update it here.

Three things are locked to one version, and move together:

| Locked                                 | Where                                                                                                |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| The package                            | `catalogs.dev` in `pnpm-workspace.yaml`, as an exact version                                         |
| The skill in `.agents/skills/yagram` | `pnpm validate:map` fails unless it is the installed version's. Never edit it here                   |
| The skill's record                     | `.agents/skill-lock.json`: its version and hash, which `skill-lock.test.ts` compares with both       |

To update it, once the new version is on npm:

1. Set the version in `catalogs.dev` and run `pnpm install`. A version under three days old waits, or is approved by name (`package-management`). When the old version is that young too, take its approval out only after the install: pnpm first checks the lockfile it has.
2. In `docs/system-map`, run `pnpm exec yagram skill .`, then set `sha256`, `forkedAt` and `sourceRef` in the skill lock. Name a file the skill gained in `.agents/LOCAL.md`, then run `node .agents/scripts/tree-status.mts --log` from the root, or `pnpm validate` fails on the changed files.
3. Read the package's `CHANGELOG.md` for what it asks of a map.

A Renovate pull request does only the first step, so `pnpm validate:map` fails on it until the second is done on its branch.

## Before you finish

1. `pnpm validate:map`, `pnpm map:diff --compare main` for the flows to read again, then `pnpm --filter @meeplewall/system-map test`.
2. The look at both drawings that `yagram` asks for, with `pnpm map:dev`, at 1300 px and at phone width.
