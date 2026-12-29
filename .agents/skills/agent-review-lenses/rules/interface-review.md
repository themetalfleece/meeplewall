---
title: Interface review
tags: review, ui, accessibility
---

## Interface review

Read `.agents/skills/ui-review/SKILL.md` and apply "Check in the code", "Check for code leftovers" and the code part of "Check for generated-looking defaults" to every component, page and stylesheet the diff changes. It names Emil's review skills to use when this checkout has them. Read `.agents/skills/ui-primitives/SKILL.md` for the rules the checks rest on.

- Check each changed component against its primitive. Markup that reimplements one is a finding under the project's rules.
- For each changed screen, find where its states are handled: loading, empty, error, long content. A state with no handling is a finding when the data can reach it. Name the data that does.
- A value that should be a token and is a literal is a finding.
- Cite a generated-looking tell by its name, the `file:line` and the fix it gives. Before reporting one, read the project's brand record: a tell the recorded direction calls for is not a finding. An invented fact and a control that reports what did not happen are findings whatever the direction. The other tells, and a point of taste from one of Emil's skills, go under "Follow-ups".

You have no browser. List under "Follow-ups" the rendered checks from `ui-review` that this change calls for, so the implementing session's report can say whether each was run.

Leave design taste alone. A choice that follows the tokens and the neighbouring screens is correct, and so is anything about the look that no tell names.
