---
name: agent-intake
description: >-
  The question phase that opens every implementation task: sweep the code the
  task touches, find every decision it holds, ask the user all of them in
  rounds with a recommended answer each, write the decision record, have a
  fresh subagent attack it, and start work only once the user has seen it. Read
  after reading the request and before creating a worktree or editing a file.
  Covers which decisions are asked and which are stated as defaults, where the
  record lives, and what to do with a decision that turns up mid-implementation.
upstream: mattpocock/skills
---

# Intake

The implementing session runs this between reading the request and the worktree setup in `.agents/skills/agent-task-workflow/SKILL.md`. Its output is a decision record the user has seen. After that the task stops only for a new decision that belongs on the ask list.

The question rounds are adapted from Matt Pocock's `grilling` (see `.agents/skill-lock.json`).

In short, and holding even if the rest of this skill has dropped out of a long session:

- **Edit nothing until the user has seen the decision record.** A bug's reproduction is the one exception.
- **Read the code and the specs before asking.** Never ask what you can look up.
- **Ask every decision a user would notice or that is costly to undo**, all the open ones at once, each with a recommended answer. State the rest as defaults.
- **Stop when every fact is looked up and nothing is left assumed in silence**, not when it feels like enough questions.
- **After that, stop only for a new decision that belongs on the ask list.**

A misunderstanding found at intake costs one answer. Found in review it costs a round, and found by the user after the report it costs the task.

## When it runs

Every implementation task, with four exceptions:

- **The request is a question.** Answer it.
- **The request is a bug report.** Set up the worktree and reproduce it first (`.agents/skills/debugging/SKILL.md`): the reproduction is a test, and writing it is not building. Intake then covers the fix, if the fix holds a decision.
- **The change has one reading and no decision in it**, such as a typo, a rename the user spelled out, or a fix whose behaviour the user already specified. Say in one line that intake found nothing to ask, then start.
- **The user says to skip it.** Skip it, and name in the final report every decision you made in their place.

A follow-up on a task that already has a record reopens that record. Ask only what the follow-up adds.

Size the intake to the task. A small change gets a short sweep and one round. The stop condition never changes: nothing is left assumed in silence.

## Sweep before you ask

**Read the code the task touches before writing a question.** A question the code answers wastes the user's turn, and a question asked without reading the code misses the decisions that only show up there.

Start with `docs/specs/` (`.agents/skills/specs/SKILL.md`): the area's spec, its decisions and its open questions. A decision the spec already holds is not asked again, and a request that contradicts the spec is the first question.

Then find, for the task at hand:

- the files and modules that change, and every caller of what changes
- the pattern this codebase already uses for the same job
- the data that moves: its shape, where it is stored, who else reads it
- what fires around it: analytics events, logs, cache tags, flags
- the docs and skills that describe the area

Run these reads as parallel `Explore` subagents when the area is wide. Stay read-only. Read the task's existing worktree when it has one. Otherwise fetch and read the remote's `main` (`git show origin/main:<path>`, or the canonical checkout when it is on an up-to-date `main`), so the sweep is not of stale code.

## Lenses

Put the task through every lens below. Each one either yields decisions or yields nothing, and "nothing" is a conclusion you reach by checking, not by skipping.

| Lens              | What it asks                                                                                         |
| ----------------- | ---------------------------------------------------------------------------------------------------- |
| Behaviour         | Every state the user can see: empty, loading, error, partial, over a limit, no permission. The copy. |
| Scope             | What the request implies but does not say. What is out.                                              |
| Data              | Schema change, existing rows, backfill, defaults, deletion, retention.                               |
| Contracts         | Every consumer of a changed route, export, event or config field.                                    |
| Access            | Who may do this, to whose data, and what checks it on the server.                                    |
| Abuse and limits  | Repeated submits, oversized input, rate limits, cost per call.                                       |
| Concurrency       | Two tabs, a double submit, a retry, a webhook delivered twice, two writers on one row.               |
| Failure           | An upstream that is down, slow or half-succeeds. What the user sees and what is left behind.         |
| Side effects      | What else changes because this does: shared components, caches, layouts, jobs, other features.       |
| Personal data     | Any new field, cookie, event or vendor that holds or receives it. Purpose, retention, consent.       |
| Languages         | New strings, formats, stored words and emails, in every supported locale.                            |
| Speed             | Whether the change fits the route's budget, adds a script, or makes a static route dynamic.          |
| Reliability       | What must not be lost, how it recovers, and what tells someone it broke.                             |
| Terms             | A word in the request that the glossary defines differently, or two words for one thing.             |
| Findability       | Whether a new route is indexable, its title, description and URL, and what a crawler receives.       |
| Accessibility     | Keyboard path, focus, names, errors, and any place the design cannot meet the standard.              |
| Tracking          | Events that must still fire, events to add or re-version.                                            |
| Rollout           | Flag or no flag, migration order, what a deploy halfway through looks like, how to turn it off.      |
| Proof             | Which test or check shows the task is done.                                                          |
| Operating changes | Env vars, config, dependencies, CI, docs.                                                            |

A project adds its own lenses for its own areas.

Some lenses have a skill behind them. Read it when the lens yields anything:

- Access, and Abuse and limits: `.agents/skills/security/SKILL.md`. Who may do what to whose data is the user's decision.
- A task that adds or replaces a store, a queue, a cache, a service or a runtime vendor: `.agents/skills/system-design/SKILL.md`. Its numbers and its comparison table go into the rounds.
- Findability: `.agents/skills/seo/SKILL.md`. Accessibility: `.agents/skills/accessibility/SKILL.md`.
- Personal data: `.agents/skills/privacy/SKILL.md`. Languages: `.agents/skills/i18n/SKILL.md`. Speed: `.agents/skills/performance/SKILL.md`.
- A task that brings in a new third-party service: `.agents/skills/agent-vendor-skills/SKILL.md`. Writing that vendor's skill is part of the task.
- Behaviour, when the task has an interface: `.agents/skills/ui-design/SKILL.md`. Whether the screen follows the existing direction or sets a new one is a question, and so is each state it lists. For a new one, also ask whether the user wants to see options first, how many (three by default, each a built page) and of which screen (`ui-design`, "Choosing a direction"). The pick is made before the interface is built. A marketing or landing page also reads `.agents/skills/ui-marketing/SKILL.md`: the kind of business, the one main action, and which photographs, prices and proof really exist are questions, and nothing it lacks is invented.

## Ask or state

Every decision the sweep and the lenses turn up goes into one of two lists. Neither list is optional and nothing stays off both.

A word with no number behind it is not an answer. "Fast", "secure", "scalable" and "simple" in a request each become a question: how fast, against what, for how many.

**Ask** when the user could reasonably want it another way and would notice: anything a person using the product sees, anything stored, anything another system depends on, anything costly to undo, and any place where the request and the code disagree.

**State as a default** when an existing pattern or rule in this repo already decides it and it is cheap to change later: a file location, a name, a helper to reuse. Write these as one line each so the user can overrule any of them.

When unsure which list a decision belongs on, ask.

**Facts are yours to find.** Never ask the user what the code, the docs or a tool can tell you. If a question waits on a fact, send a subagent for it and ask the rest of the round meanwhile.

## Rounds

Treat the decisions as a tree: some can only be asked once another is settled.

1. A round holds every question whose prerequisites are settled. Ask all of them at once, numbered, in plain chat text.
2. Give each question a recommended answer and word the question so "yes" accepts it. List the realistic alternatives when there are more than two.
3. Put the stated defaults under the questions.
4. Wait. The answers settle decisions and open new ones. Ask the next round.

```markdown
**Q1. <title>.** <the question, with what you found in the code that makes it a question>
Recommended: <answer, and the reason in one sentence>

**Q2. <title>.** <...>
Recommended: <...>

Defaults, unless you say otherwise:

- <decision>, following <the pattern or rule>
```

There is no cap on questions or rounds. A question that depends on an open question in the same round belongs to the next round. An answer that contradicts the code or an earlier answer is a new question, not something to reconcile on your own.

## The decision record

Write the record when the rounds end, as a draft at `<id>.decisions.md` in the session's scratch or temp directory. Nothing in the repository changes before the user has seen it.

`<id>` is the task's id: the branch name the user gave, the tracker's branch name, or a short kebab-case name for the change. Fix it now. It names the worktree, the branch and the record, and it stays the same when the user says to work in the current checkout.

**Once the user has seen it, save it into the repository at `docs/agents/decisions/<id>.md`**, in the worktree, as part of the task's first edit. The user commits it with the change, so a session on another machine or account can open the branch and find what was decided and why.

`docs/agents/` holds process notes: decision records, progress files and the feedback log. Reviewers are told to leave that directory out of what they read (`.agents/skills/agent-code-review/SKILL.md`), so the record does not tell the reviewer in `.agents/skills/agent-review-loop/SKILL.md` what the change is for. Never put task context anywhere else in the tree. The specs are not task context: they state what the product does, in product terms, and a reviewer may read them.

It holds:

- **Goal.** One paragraph, in product terms.
- **Decisions.** Each question and its answer, in the user's words where they chose against the recommendation.
- **Defaults.** As stated.
- **Out of scope.** What the task will not do.
- **Touches.** The areas that will change and the consumers that depend on them.
- **Risks.** Which review lenses in `.agents/skills/agent-review-lenses/SKILL.md` this change calls for, and why.
- **Interaction requirements**, when the task builds or substantially changes an interactive component: its WAI-ARIA pattern's requirements and the accessibility skill's own rules, one line each, as `.agents/skills/accessibility/SKILL.md` lists under "Known requirements, listed before building". The implementer proves each with a test before review.
- **Done when.** The checks that show it works.

## Challenge the record

Before showing the record to the user, spawn one fresh general-purpose subagent. Give it the draft record's path and the repository path, and nothing else:

```text
Read the decision record at <path> and the repository at <path>. Do not edit anything. List what an implementer would still have to guess: decisions the record does not make, statements the code contradicts, side effects it does not mention, and cases it leaves undefined. Cite the file for each. Return the list, or say there is nothing.
```

It has none of the conversation, so anything the record leaves unsaid reads to it as a gap. Check each item against the code. A gap that is a fact, you fill. A gap that is a decision becomes one more round. An item that is wrong, you drop.

## Show the record, then build

Show the user the finished record: the decisions as answered, the defaults, what is out of scope, and the slices if the task is large.

- **When the rounds or the challenge changed anything the user has not seen**, such as a new default, a gap you filled or a reading you chose, ask them to confirm and wait.
- **When the record only restates their own answers**, say you are starting and start. They answered the questions. Asking them to approve their answers is a second gate that adds nothing.

Then save the record into `docs/agents/decisions/` and write its durable parts into `docs/specs/`, as the first edit of the task: criteria, rules, out-of-scope lines and decisions, as `specs` describes. The record is the history of this task. The spec is the standing truth the next task reads.

Then implement everything in the record.

A decision that turns up mid-implementation goes through the same split. If it belongs on the ask list, stop and ask it. If it is a default, take it, add it to the record, and name it in the final report. Never widen the scope, and never drop part of it, without asking.

The final report says where the record is.

## What the user's answers teach

An answer against your recommendation, a question the user had to raise because no round asked it, and a correction to something you stated as a default each show a gap in these skills. Note each as it happens, in the user's own words, and write it to `docs/agents/feedback.md` once the worktree exists, as `.agents/skills/agent-task-workflow/SKILL.md` describes.

A new project starts with `.agents/skills/agent-project-setup/SKILL.md` instead of this skill. In an existing repository with no `docs/specs`, apply the exceptions above first. If the task still needs intake, offer once to adopt the specs as that skill describes, and if the user declines, run this intake as usual and create only the spec file the task needs.
