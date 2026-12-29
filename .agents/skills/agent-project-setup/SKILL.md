---
name: agent-project-setup
description: >-
  Read when the user starts a new project or hands over a product spec for
  something not yet built. Installing this tree in a repository that already
  has code starts with `agent-tree-sync`, and a feature brief in a project that
  has the tree goes to `agent-intake`. Covers the kickoff interview
  over the user's specs, the stack and product decisions to confirm, what is
  written where in the repository, and what only the user can run.
---

# Project setup

A project starts with the largest intake it will ever have. The user arrives with specs, sometimes many pages. The job is to turn them into a repository where every decision is written down, nothing was assumed, and any later session, on any account, finds what it needs in the files.

**Scaffold, install and write nothing until the user has confirmed the kickoff record.** A kickoff always waits for an explicit yes: it fixes the stack, and nothing later is as costly to undo.

This skill is the project-sized form of `.agents/skills/agent-intake/SKILL.md`. Its rounds, its recommended answers, its ask-or-state split and its challenge step all apply here. Read it first.

Before the tree is installed, the paths in these skills resolve against the skills repository itself: `.agents/skills/<name>/` is its `skills/<name>/`. If this file reached you through a link in a personal skills directory, the repository is where the link points: resolve it and read the other skills from there.

## 1. Read everything the user gave

Read the whole spec before asking anything. Then write, for yourself:

- the product in one page, in your own words
- every area of behaviour it describes
- every term it uses for a product concept, and each place two terms seem to mean one thing or one term two things

## 2. Find what the spec does not settle

Go through the spec line by line and list each place where an implementer would have to guess:

- **Unclear.** A statement with more than one reading.
- **Missing.** A state, a role, a limit, an error or a flow the spec needs and does not mention. Put every area through the lenses in `agent-intake`.
- **Contradictory.** Two statements that cannot both hold.
- **Unstated but implied.** What the spec takes for granted: that users have accounts, that there is an admin, that data is kept forever.
- **Unbuildable as written**, or far more costly than an alternative that serves the same purpose. Say so and offer the alternative.

Each of these is a question for the rounds. None is resolved by picking the likelier reading.

## 3. Confirm every structural decision

**Ask each of these, even when the spec already names a choice.** A technology named in a spec is often a habit or a placeholder. Confirm it, with the numbers that support or strain it. Each one goes through `.agents/skills/system-design/SKILL.md`: numbers first, the default, the comparison table.

- **The budget.** What the user will pay a month, before any paid vendor is recommended. Beside each vendor the spec names, offer the self-owned option and what it costs to run.
- **Where it runs.** Hosting, regions, environments, how a deploy happens.
- **The database.** Which one, hosted where, and how the schema is migrated.
- **Accounts.** Whether people sign in at all, with what methods, and where logins are stored: a vendor or in-house. Sessions, password reset, account deletion.
- **Who is who.** Roles, organisations or teams, and how one customer's data is kept from another's (`.agents/skills/security/SKILL.md`).
- **Money.** Whether anything is paid for, through which provider, with what plans, taxes and refunds.
- **Messages.** Email, SMS and notifications: which provider, which messages, who writes them.
- **Files.** Uploads, where they are stored, size and type limits.
- **Work outside a request.** Scheduled jobs, queues, webhooks received.
- **Search and caching**, if the product needs either beyond what the database and framework give.
- **Analytics, logging and error monitoring.** Which tools, and what may be sent to them.
- **Feature flags** and how a release is rolled out and rolled back.
- **Personal data and law.** What is collected and why, the regions served, consent, retention, export and deletion (`.agents/skills/privacy/SKILL.md`).
- **Speed.** The budgets, the routes they apply to, the slowest device to serve, and whether real visits are measured (`.agents/skills/performance/SKILL.md`).
- **Staying up.** How much downtime and data loss is tolerable, backups and restore, and what alerts whom.
- **What already exists.** Data to import, a system being replaced, URLs that must keep working, and how the switch happens.
- **Languages and regions.** Locales, currencies, time zones, and who translates (`.agents/skills/i18n/SKILL.md`).
- **Who can find it.** Which routes are indexable, and whether AI crawlers may fetch the site (`.agents/skills/seo/SKILL.md`).
- **Who can use it.** The accessibility level, the supported browsers and the narrowest viewport (`.agents/skills/accessibility/SKILL.md`).
- **How it looks.** An existing brand and design system, or a new direction. For a new direction, whether the user wants to see options first, and how many (`.agents/skills/ui-design/SKILL.md`, "Choosing a direction"). The pick goes into the brand record before the first screen is built.
- **Emil's paid skills.** Whether the user has a licence for Emil Kowalski's paid skills. With one, they install them into their own checkout at the end of setup. Without one, or for now, the free rules in `.agents/skills/ui-emil/SKILL.md` apply and nothing else changes. Ask yes or no only, never for the token. In a team each member has their own licence and answers for themselves.
- **A marketing site.** Whether the project includes one, as its own app or a route group, and who supplies its copy, photographs, prices and proof (`.agents/skills/ui-marketing/SKILL.md`). It is public, so the findability, speed and accessibility decisions above apply to it first.
- **The repository.** One app or a workspace, the package scope, the Node and package-manager versions.
- **Proof.** The levels of testing, what the gate runs, what CI must pass.
- **Third parties.** Every other service the spec names or implies, and who holds the accounts and keys.

For each, find what can be found first: an existing account, a constraint in the spec, a price. Then ask with a recommendation. A decision the user defers goes to open questions with the default in force meanwhile.

### Which skills apply

The tree holds a skill for every case, and a project reads only the ones its decisions call for. Once the structural decisions are in, confirm with the user, in one question, which of these optional areas the project has:

| The project has                                                  | Skill                      |
| ---------------------------------------------------------------- | -------------------------- |
| A marketing site or landing pages                                | `ui-marketing`             |
| Its own database                                                 | `database`                 |
| Frontend analytics                                               | `analytics`                |
| Feature flags                                                    | `feature-flags`            |
| A heavy third-party SDK in the browser                           | `sdk-islands`              |
| A feature with several interchangeable providers behind one flow | `feature-architecture`     |
| Reads from upstream services                                     | `server-reads`             |
| Entities configured per environment (regions, plans, providers)  | `config-registry`          |
| A CDN in front of `public/` assets                               | `static-assets`            |
| An issue tracker the user starts tasks from                      | `agent-issue-tracker-sync` |

Every other skill applies to every project. `i18n` stays even with one locale, since its formatting and layout rules still hold, and `seo`, `performance`, `accessibility`, `security` and `privacy` stay because a project always has at least a sign-in page and a form. The interface skills (`ui-design`, `ui-emil`, `ui-primitives`, `ui-review`) apply to every project with an interface.

Write the answer into the kickoff record as a list of the skills that do not apply, each with the decision that rules it out ("no database: every read goes to the vendor's API"). Step 6 turns it into the root `AGENTS.md` index and the `unusedSkills` setting. When a later task adds the area, that task moves the skill back (`.agents/README.md`, "How a project picks its skills").

## 4. Ask in rounds

Use the rounds from `agent-intake`. Structural decisions come first, since most product questions depend on them. Group a round by area so the user can answer in one pass. **A round too long for the question tool is a form, never a wall of chat**: one local HTML page where every item is preset to the recommendation, the user changes only what they disagree with, and one button copies the answers to paste back. There is no cap on questions or rounds. Stop when nothing is open that the first areas to be built depend on, and everything else is either decided or in open questions with a default.

## 5. Challenge, then confirm

Write the kickoff record, as a draft in the session's scratch directory: the product page, every decision with its answer, the defaults, what is out of scope, the areas in the order they will be built, and the open questions. Have a fresh subagent attack it, as in `agent-intake`. Then show it to the user and wait for their confirmation.

## 6. Write it into the repository

After the confirmation, and before any product code:

1. **The repository.** If none exists, ask where it goes and create the directory. The user runs `git init` and every commit: `.agents/skills/agent-git-policy/SKILL.md` holds from the first file.
2. **The skills tree, at `.agents/`**, installed as `.agents/skills/agent-tree-sync/SKILL.md` describes: copied in, the upstream commit recorded, the local change log started, and the tools' links made at once with `link-agent-config.mts`. It must be inside the repository, so a session on another account has it. Ask the user which way:
   - a git subtree, which keeps the upstream's history. The user runs the command, since it commits. Updates go through `tree-update.mts` either way.
   - a plain copy, which the agent can make now and the user can convert later.
3. **The application itself**, scaffolded with the framework's own generator and the package manager, Node version and layout the decisions fixed. This creates the `package.json` the later steps wire into. Scaffold only: no product code yet.
4. **`AGENTS.md`** from `.agents/templates/AGENTS.md`, with the placeholders filled from the decisions. Remove the index entry of each skill the kickoff record says does not apply and name the same skills under `unusedSkills` in `agents.config.json` at the repository root, or `pnpm validate` fails on each one. Leave their directories in `.agents/skills/`. Nested templates for a workspace.
5. **The specs.** `docs/specs/README.md`, one file per area, and `open-questions.md`, from `.agents/templates/docs/specs/`, as `.agents/skills/specs/SKILL.md` describes. Every criterion the user confirmed, every decision with its reason. Criteria are unproved until their tests exist.
6. **An ADR** for each structural decision that qualifies, from `.agents/templates/adr.md`.
7. **`SECURITY_MODEL.md`** from its template, filled from the accounts, roles and personal-data decisions.
8. **A vendor skill for each third-party service chosen**, as `.agents/skills/agent-vendor-skills/SKILL.md` describes, before any code that calls it.
9. **`docs/agents/feedback.md`** from its template, with an entry for each correction the user made during kickoff, and the kickoff record itself saved as `docs/agents/decisions/kickoff.md`.
10. **The tooling**: the scripts and hooks wired as `.agents/README.md` describes, then `pnpm agents:link` and `pnpm validate`.

Then tell the user what only they can run:

- the first commit, and the subtree command if they chose it
- `claude plugin install security-guidance@claude-plugins-official --scope project`, which the project settings enable but cannot install
- `node .agents/scripts/emil-skills.mts`, when they have a licence for Emil's paid skills. Run `--status` first and leave this out when they are already there. It asks for their own token, or the whole install command they were given, without showing it, and each teammate runs it in their own checkout
- sign-ups for the third-party accounts the decisions call for, and where each key goes (`.agents/skills/env-config/SKILL.md`)

## 7. Chart the work and build

A product spec is more than one reviewable change, so it is built through `.agents/skills/agent-orchestration/SKILL.md`: a map and a task graph in `docs/agents/plan/`, decisions before building, and milestones the user reviews and commits one at a time. Building options is its first `prototype` task when the direction is new and the user wants to see some, and every task that renders a screen waits for its pick. The kickoff record is its starting point.

Record each area's status in `docs/specs/README.md` as milestones land.

## Adopting the tree in an existing project

The same steps, in a worktree of the existing repository, with the code as the first source and no scaffold step. Which optional skills apply is read from the code first (a migrations directory, an analytics provider, a marketing route group) and then confirmed. The existing look is the brand: write the brand record from it, and choose a new direction only if the user asks for a restyle. The question about Emil's paid skills is asked here too. Read the code and write draft specs from what it does. Mark every criterion unproved or name its existing test. Then ask the user to confirm the drafts area by area: what the code does is not always what was meant. Record structural decisions already made as ADRs dated today, with "as found" for the numbers nobody remembers.

## What to say when the session cannot do a step

For a step that needs the user, such as a commit, an account, a payment or a secret, name the exact command or action and wait. Never work around it.
