---
name: specs
description: >-
  Read before changing behaviour that `docs/specs/` describes, when writing
  confirmed decisions into a spec, when adding a criterion or its test, when a
  spec and the code disagree, and when asked for a drift pass. The specs and
  the tests are the source of truth, so a session with no history can pick the
  work up. Covers where specs and process notes live, the criterion form, the
  test each criterion names, and the rule that a spec changes with the code.
---

# Specs

What the product is meant to do lives in `docs/specs/`. What it does lives in the code. The tests tie the two together. Nothing that matters lives only in a conversation: a session on another machine, with another account and no history, must be able to read the repository and know what was decided and why.

## Where things live

| What                                                                | Where                                                                          |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| The product in one page, and the index of spec files                | `docs/specs/README.md`                                                         |
| One area of behaviour: a feature, a flow, a page group              | `docs/specs/<area>.md`                                                         |
| A structural decision and the numbers behind it                     | `docs/adr/<NNNN>-<slug>.md` (`.agents/skills/system-design/SKILL.md`)          |
| Roles, scoped data, personal data, shared protections               | `SECURITY_MODEL.md` (`.agents/skills/security/SKILL.md`)                       |
| Questions nobody has answered yet                                   | `docs/specs/open-questions.md`                                                 |
| What the user corrected or asked that the skills did not anticipate | `docs/agents/feedback.md`                                                      |
| What one task decided, and why                                      | `docs/agents/decisions/<id>.md` (`.agents/skills/agent-intake/SKILL.md`)       |
| The plan for work larger than one task                              | `docs/agents/plan/` (`.agents/skills/agent-orchestration/SKILL.md`)            |
| Where a task in progress stands                                     | `docs/agents/progress/<id>.md` (`.agents/skills/agent-task-workflow/SKILL.md`) |

Templates are in `.agents/templates/docs/`. `.agents/skills/agent-project-setup/SKILL.md` creates the set for a new project.

## What a spec file holds

A spec states behaviour a person could observe, in product terms. It is not a design document and holds no implementation: no file names, no function names, no library choices. Those go stale on the next refactor and still pass every check.

Each area file has:

- **Purpose.** Who this is for and what they get from it.
- **Behaviour.** Numbered criteria, most important first. Each one is a single statement that is true or false of the running product, in one fixed form: **"When <state or event>, <who or what> <observable result>."** For example: "When the cart is empty, the checkout button is disabled and says why." A criterion that needs "and" between two results is two criteria. An adjective with no number behind it, such as fast, secure or easy, is not a criterion yet: ask for the number.
- **Rules.** Limits, permissions, validation and copy that apply across the criteria.
- **Out of scope.** What this area deliberately does not do. This is as much a decision as the rest.
- **Assumptions.** What the area takes for granted that nobody confirmed. Each one is a candidate open question.
- **Decisions.** Each choice that a reader would otherwise question, with the date and the reason in a line. The repository is public, so a line states the decision alone: no quote, no word of who asked or what was recommended, no pointer to `docs/agents/`, which git ignores here.
- **Proved by.** For each criterion, the test that would fail if it stopped being true.

Write criteria the way `.agents/skills/writing-style/SKILL.md` asks: one idea per sentence, the actor named, no adjectives standing in for a number.

## Criteria and tests

**Every criterion has a test, and the spec names it.** The link is kept in the spec's "Proved by" list, as the test file and the test's name. Test names describe the behaviour and carry no ids, as the project rules require.

A criterion with no test is listed as unproved, with the reason. An unproved criterion is a gap to close, and a finding in review when the change that added it could have tested it.

A test that proves nothing in any spec is fine. Specs cover behaviour a person can observe, and many tests cover mechanics beneath that.

## The spec changes with the code

**A change to behaviour changes its spec in the same change.** The order within a task:

1. Read the specs for the area before intake's first question (`.agents/skills/agent-intake/SKILL.md`). A decision the spec already holds is not asked again.
2. Once the user has seen the decision record, write its durable parts into the specs: new or changed criteria, rules, out-of-scope lines and decisions. Structural choices become ADRs. This is the first edit of the task.
3. Write the tests for the new criteria.
4. Write the code until they pass.
5. Fill "Proved by" with each test's file and exact title, and move each criterion this change proves out of "Unproved".

A spec that describes behaviour the code no longer has is a defect of the same weight as a failing test. Renaming a test updates every row that cites it. Changing a limit, a method or who may do something rereads the area's criteria and rules for the old claim, not only for the old name.

**A "Proved by" row quotes only test titles, and a check proves each one still names a test.** A retitled test leaves a row that still reads as proof, and review finds it only by chance: in one measured loop a stale title was found twice, a round apart. `.agents/scripts/check-proofs.mts`, which a project runs from `validate` and in CI, fails on a stale title: every quoted title in a "Proved by" section of `docs/specs/*.md`, and in each "proved by" or "proved in" clause of `SECURITY_MODEL.md`, must name a test in the backticked test file it is tied to: before it in a spec row; after it, as ``"title" in `file` ``, in the security model. A whole describe title counts as well, since a describe block proves its tests. Any describe titles may come before it, and `%s`, `$name` or `${...}` are read as a pattern, though a title made only of parameters (a `describe.each` named `$route`) may only lead, never end, a cited title. So in those places quote only test titles: write interface copy or any other quoted words in italics (_no limit_), or the check reads them as titles, and reports one tied to no test file. A security-model clause that opens with a backticked file reads as a spec row (`file`: "title"; `file`: "title").

**The system map tells the behaviours a visitor would notice**, in its own words and without their numbers, so no check finds one that changed. The map's monthly review finds it (`system-map`).

## When the spec and the code disagree

Neither wins by default. Find out which is right before touching either: read the tests, the git history of both, and the decisions in the spec. If a decision recorded in the spec says the spec is right, the code has a bug. If the code is tested and deliberate and the spec was never updated, the spec is stale. If you cannot tell, ask the user, and put the question in `open-questions.md` if it does not block the task.

Never resolve a disagreement by quietly editing whichever is easier.

## One word per thing

The glossary in `docs/specs/README.md` gives each product term one meaning. Code, specs, tests and interface copy use that word. When the user or a spec uses a term that conflicts with the glossary, or two words for one thing, raise it at once as a question and update the glossary with the answer. A name in the code that disagrees with the glossary is renamed or recorded as an open question.

## The drift pass

Tasks only meet the parts of a spec they touch, so disagreement elsewhere goes unseen. When the user asks for it, and before starting work on an area that has not been touched for a while, walk the area's spec against the code and report:

- criteria the code does not meet
- behaviour the code has that no criterion covers
- criteria marked proved whose test no longer exists or no longer asserts the behaviour
- unproved criteria
- assumptions and open questions that the code has since answered one way

Report only. Each item then follows "When the spec and the code disagree". Run one fresh subagent per area, given the spec and the repository, so the reader is not the session that wrote either.

## Open questions

Anything a spec needs that nobody has decided goes in `docs/specs/open-questions.md`: the question, what it blocks, and the default that is in force meanwhile. A task that touches an area reads its open questions first and asks the ones it depends on. An answered question moves into the area's Decisions and leaves the list. Questions that wait for the user are put to them the next time they are present, not left in the file.

**A session that edits a spec commits it when it may, or hands it to the session that owns the work, before it ends.** A spec left in an old worktree does not exist for anyone else.

## What a reviewer does with specs

Specs are standing documents of the repository, like `AGENTS.md`. Every reviewer may read them, the general one included. A change that alters behaviour and leaves its spec untouched is a finding, and so is a new criterion with no test. The `spec-conformance` lens in `.agents/skills/agent-review-lenses/SKILL.md` checks the change against the task's own decision record as well.
