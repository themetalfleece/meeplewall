---
name: agent-orchestration
description: >-
  Read when the work is too large for one task: a product spec, a kickoff
  record or a feature with many criteria that must be split into smaller tasks
  and built over many sessions. Also when resuming such work, and when the user
  asks what is left, what is blocked or what comes next. Covers charting the
  work as a map and a task graph in markdown files in the repository, resolving
  open decisions before building, cutting milestones a person can review, and
  running implementer subagents while the orchestrating session keeps the plan.
upstream: mattpocock/skills
---

# Orchestration

A large spec fails in one of two ways: built as one enormous change nobody can review, or cut into tasks up front as if everything were already known. This skill does neither. It keeps a map of what is decided and what is still unclear, a graph of small tasks with what blocks each, and it builds in milestones a person can review and commit.

The map, the frontier and the "fog" come from Matt Pocock's `wayfinder`, and the vertical slices and task graph from his `to-tickets` and `implement-spec` (see `.agents/skill-lock.json`).

In short:

- **The plan lives in `docs/agents/plan/`**, as files, so any session on any machine can continue it.
- **The orchestrating session plans, delegates, reads diffs and talks to the user. It does not write product code.**
- **Decide before building.** Open decisions are tasks too, and they come first.
- **A milestone is one branch and one reviewable change.** The user commits it before anything that depends on it starts.
- **Do not chart what you cannot see yet.** Unclear work stays in the map as fog until a decision sharpens it.

## When to use it

After `.agents/skills/agent-project-setup/SKILL.md` has confirmed a kickoff record and written the specs, or when a single request is plainly more than one reviewable change. If charting finds no open decisions and everything fits one milestone, this skill is not needed: go to `.agents/skills/agent-task-workflow/SKILL.md`, which slices a single task by itself.

## The files

Templates are in `.agents/templates/docs/agents/plan/`. `docs/agents/` is never read by reviewers (`.agents/skills/agent-code-review/SKILL.md`).

**`docs/agents/plan/MAP.md`** is the whole effort at low resolution, loaded at the start of every session:

- **Destination.** What done looks like, in a few lines. Every session reads it before choosing work.
- **Notes.** Standing preferences for this effort, and the skills every task should read.
- **Milestones.** The ordered list, each with its state and its branch.
- **Decisions so far.** One line per resolved decision, pointing at its task file. The map indexes. The task file holds the detail.
- **Not yet specified.** The fog: work you can tell is coming and cannot yet phrase as a precise task. It is also the later list for a review follow-up that belongs to later work (`agent-review-loop`, its `after-findings` rule).
- **Out of scope.** What this effort will not do, with the reason.

**`docs/agents/plan/tasks/<NN>-<slug>.md`** is one task. It has a type, the milestone it belongs to, what blocks it, a state, and a body sized so one fresh subagent can finish it.

| Type        | Resolved by               | Is                                                                                                                     |
| ----------- | ------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `decision`  | The user                  | A question whose answer shapes later tasks. Asked with a recommendation, as in `.agents/skills/agent-intake/SKILL.md`. |
| `research`  | A subagent, alone         | A fact a decision waits on: a vendor's limits, an API's behaviour, what the existing code does.                        |
| `prototype` | A subagent, then the user | A cheap, throwaway thing to react to, when "how should it look or behave" is the question.                             |
| `manual`    | The user                  | Something only a person can do: an account, a key, a purchase, a commit. The task is the exact checklist.              |
| `build`     | An implementer subagent   | A vertical slice of the product.                                                                                       |

For interface work with no chosen direction, when the user wants to see options, building them is a `prototype` task (`.agents/skills/ui-design/SKILL.md`, "Choosing a direction"), and every `build` task that renders a screen is blocked by it. One subagent builds each option, so the options do not copy each other. After the pick, a `build` task that renders a screen names `ui-design`, `ui-emil`, `ui-primitives` and the brand record among what its implementer reads.

A task is **blocked** until every task it lists under "Blocked by" is done. **The frontier** is every task that is open and unblocked. Refer to a task by its title in anything the user reads, never by its number alone.

## Charting

1. **Name the destination** with the user. It fixes the scope, so it comes first.
2. **Go wide before deep.** Walk the spec area by area and list the open decisions and the first buildable slices. Do not resolve anything yet.
3. **Write the map**, with the fog sketched into "Not yet specified".
4. **Write the tasks you can state precisely now.** The test for a task is whether you can phrase the question or the slice exactly, not whether you can do it yet. A blocked task is still a task. What you cannot phrase stays in the fog, and one patch of fog may later become several tasks or none.
5. **Wire "Blocked by" in a second pass**, once every task has its number.
6. **Group the build tasks into milestones** and order them.
7. **Show the user the map and the first milestone** and let them change the order, the grain and the scope. Then start.

### Build tasks are vertical slices

- Each cuts a narrow but complete path through every layer it needs: schema, server, interface, tests. Never one layer across the whole product.
- Each is demonstrable or checkable alone, and names the spec criteria it makes true (`.agents/skills/specs/SKILL.md`).
- Each fits one implementer's context. If describing it takes more than a short page, split it.
- **Each fits one reader.** A task expected to pass the review loop's reader limit (about 1,000 added and changed lines, `.agents/skills/agent-review-loop/SKILL.md`, "A limit on what one reader is given") is split before it is built, not cut into areas at review. The usual cut is the server and data half (schema, procedures, routes, their tests) as one task and the interface half as the next, blocked by it, each with its own review loop. This is the one cut by layer the slicing allows: both halves belong to the same feature and land in the same milestone.
- A build task that makes or substantially changes an interactive component lists its interaction requirements in its file (`.agents/skills/accessibility/SKILL.md`, "Known requirements, listed before building"), so the implementer tests each before review.
- Preparatory refactoring that makes the slices easy comes first, as its own tasks.
- Say what the slice delivers, from the user's side. Leave out file paths and code, which go stale. The exception is a snippet from a prototype that states a decision more exactly than prose: a schema, a state machine, a type.

**A wide mechanical change is the exception.** A rename or retype that touches the whole codebase cannot land as a slice. Sequence it as expand, migrate, contract: add the new form beside the old, move the callers over in batches that each stay green, then delete the old form in a task blocked by every batch.

### Milestones

A milestone is a set of build tasks that land together as one branch and one worktree, and that a person can read in one sitting. Each task has its own review loop before its commit, and the milestone has one more over the whole branch. A handful of slices, not dozens.

- The first milestone is the thinnest path through the whole product, so the stack decisions are proved end to end before breadth.
- A milestone depends on another only where its code needs the other's code.
- **A milestone that depends on another starts only once the first is committed**, by the user, or by this session when they asked or gave standing approval. It branches from the remote's `main` once that is merged, or from the first milestone's branch if the user says to stack. Never build on another worktree's uncommitted files.

## Working the frontier

Each pass, load the map, find the frontier, and take everything on it that can move:

1. **Decisions.** Put every open, unblocked decision to the user in one round, each with a recommendation. Record each answer in its task file, close it, add its line to "Decisions so far", and write anything durable into the specs or an ADR.
2. **Research and prototypes.** Spawn one fresh subagent per task, in parallel, in the background. Each gets the task file's path and writes its findings into that file. When several subagents work on one task file, such as one per interface option, each reports back and this session writes the file. Do not wait for them to ask the decisions that do not depend on them.
3. **Manual tasks.** Give the user the checklist and go on with whatever does not depend on it.
4. **The next milestone whose blockers are done.** Run it as below.
5. **After each resolution, redraw.** Turn any fog the answer has sharpened into tasks and remove it from "Not yet specified". Close tasks the answer made unnecessary. Move anything that turned out to lie beyond the destination to "Out of scope", with a line saying why. If an answer invalidates other tasks, change or delete them.

**Mark a task as claimed in its file before working on it**, and done when it is. Another session may be reading the same plan.

## Running a milestone

A milestone is one task in `agent-task-workflow`, run in supervised mode. Its intake is already done: the decision record is the map's decisions plus the milestone's task files.

1. Set up the milestone's worktree and branch.
2. Spawn an `implementer` subagent per build task, in blocking order. Give it paths, not prose: the worktree, the task file, the spec files, the map. Tasks that touch no file in common may run at once. Everything else runs in turn.
3. Read each implementer's diff before the next one starts. Settle its questions from the map, or take them to the user. Run the task's own review loop (`.agents/skills/agent-review-loop/SKILL.md`), and have the task committed when that loop ends: by the user, or by this session under standing approval (`.agents/skills/agent-git-policy/SKILL.md`). Without that approval, this stops for the user at each task. Mark the task done in its file.
4. When every task is committed, finish as the workflow says: the running-app check, the self-review, the branch check (`agent-review-loop`, its `round-check` rule), and the milestone's own review loop over the whole branch against its base, sized by what the milestone touches, with `spec-conformance`. `spec-conformance` gets the map and the milestone's task files as its record.

   **The whole browser suite waits for the end of the numbered milestone.** One split into parts (5a, 5b, 5c) merges each part on its branch check, and the last part ends with the one full run for them all. The `round-check` rule says what the run holds, the few other times it is due, and why a failure never repeats it.

   **Start the full run beside the merge review, not before it.** Once the readers are spawned, start it in the background in its own copy of the tree the review reads (no build output, caches or ignored files) and on its own port, since two builds or browser runs in one directory collide. Nothing edits the branch until it has finished and every reader has returned. A failure is a finding of that review round, checked and fixed like any other. Start it while nothing else heavy runs on the machine, so the load does not cause a timing flake.
5. **Commit and mark it done**, under the grant in `agent-git-policy`: commit the milestone's last changes on its branch, mark its map row done and delete its progress file in a commit of its own. The branch lands on `main` through a pull request the user opens or asks for. Report what is ready and which milestones it unblocks. A merge whose tree is the one already checked needs no run on `main`.

Milestones with no dependency between them may run at the same time, each in its own worktree, two or three at most. More than that and the reviews pile up faster than a person can read them.

## Keeping the orchestrator's context small

The orchestrating session holds the map and the conversation with the user. Everything else is on disk.

- Load the map, not every task file. Open a task file when you act on it.
- Tell a subagent where to read, never what the file says.
- Take a subagent's report as a pointer to what changed, then read the change.
- **End the session at a milestone boundary** when it has run long. A fresh session reads the map and continues, and loses nothing, because nothing lived only in the conversation.

## Resuming

A session that finds `docs/agents/plan/MAP.md` reads it first, then the task files that are claimed or on the frontier. It tells the user where the effort stands in a few lines: the milestones done, the one in progress, the decisions waiting on them, and what it will do next. Then it works the frontier.

**When the frontier is empty and fog remains, ask the user how to turn it into tasks.** The map is not done while "Not yet specified" holds anything.

**A spec edited in a side session is committed or handed over before that session ends.** One left in an old worktree is invisible to the main build. On resuming, look for worktrees with uncommitted changes under `docs/specs/`.

A task claimed by a session that is gone is taken over after checking its worktree for work in progress.

## What the user sees

At any point the user can ask where things stand. Answer from the files: milestones by state, decisions waiting for them first, what is blocked and on what, and the fog that remains. The plan is theirs to redirect: a changed destination, a reordered milestone or a dropped area is written into the map before any more work starts.
