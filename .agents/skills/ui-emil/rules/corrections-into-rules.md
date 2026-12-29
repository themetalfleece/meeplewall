---
title: Turning corrections into rules
tags: taste, brand-record, corrections, rules
---

## Turning corrections into rules

Every correction a user makes to the look or feel is taste the agent did not have. Written down as a rule with its reason, it holds for the next session. Left in a conversation, it is made again.

This writes rules. It changes no component, and it adds no rule the user did not express.

### Where the corrections come from

**The current conversation, and what the user tells you.** Read past session transcripts only when the user asks, for the sessions they name.

Explicit corrections are the minority. Five signals count:

| Signal                       | Example                                                                 | What it gives                                                                                  |
| ---------------------------- | ----------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Explicit correction          | "No, a soft shadow, not a border"                                       | The rule, often with its reason                                                                |
| Silent edit                  | The user changed a duration in a file you wrote                         | Your default was wrong and their value is the rule. Found by a file changed outside your edits |
| Repeated nudge               | "Smaller." "Still too big." "OK."                                       | Record where they landed, not the steps                                                        |
| Revert or rejection          | "Undo that", a variant picked over another, something you added deleted | What not to do. The reason is usually missing, so ask                                          |
| Confirmed non-obvious choice | "Yes, keep the icon outside the button"                                 | Recorded only if a fresh session would plausibly do otherwise                                  |

For each, keep the user's exact words or the diff, what you had done, what they wanted and any reason they gave.

Not taste, and skipped: a functional bug, content for one screen ("the headline should say Pricing"), and a correction to your understanding of the task. A correction about how the agent works goes to `docs/agents/feedback.md`.

### Filter

Ask of each: would a fresh session building a different component in this project make the same mistake?

- **No.** A one-off. Skip it, and list it as skipped.
- **Yes, and a rule already says so.** The rule failed. Rewrite it stricter (a number, a token, "never"). Do not add a duplicate.
- **Yes, and a rule contradicts it.** Show both. The user picks.
- **Yes, and a violation can be found by matching code.** It becomes a check, with one line in the record for the reason.
- **Yes, otherwise.** A rule to write.

### Generalise to the class

Pick the narrowest level that would have prevented the mistake on the next, different component.

| Level     | Example                                                                                | Verdict                                       |
| --------- | -------------------------------------------------------------------------------------- | --------------------------------------------- |
| Instance  | "The pricing card gets a shadow, not a border"                                         | Too narrow: it protects one card              |
| Class     | "Raised surfaces (cards, popovers, menus) use the raised shadow token, never a border" | Write this                                    |
| Universal | "Never use borders"                                                                    | Too broad: it breaks inputs, dividers, tables |

The same correction on two different components is evidence for the class level. When two levels both seem right, ask.

Write it strictly: the project's token names and values, "always" or "never". Softer wording only when the user framed it as a preference.

**Never invent the reason.** Use theirs, in their words. When they gave none, propose one, mark it inferred, and have it confirmed before writing. A wrong reason is worse than none, because the next session extends it to cases it does not fit.

**Test the rule alone.** Read only the rule and its reason and picture the original task. If a session knowing nothing else could still produce the wrong version, add the value, the token or the exception.

### Where it goes

- **A check beats a sentence.** A banned value, a literal where a token exists or a forbidden property becomes a lint rule or a token restriction (`.agents/skills/typescript-style/SKILL.md`, "Writing a lint rule"), with one line in the record. A check runs every time. A sentence is skipped when the context is full.
- **Otherwise the brand record** (`.agents/skills/ui-design/SKILL.md`, "One brand, owned by the UI package"), under the matching heading: surfaces, colour, typography, spacing and layout, motion, interaction, copy.
- **A section that grows past about 40 lines and matters to only some tasks** moves to a project skill, with a one-line pointer left behind.

The rules go in the brand record, wherever the project keeps it (`.agents/skills/specs/SKILL.md`).

Entry shape: the rule in one bold sentence, its reason on the next line, then the date and the user's words. When a later correction conflicts, the entry shows which is newer and what was said.

```md
- **Raised surfaces (cards, popovers, menus) use the raised shadow token, never a solid border.**
  Why: a solid border makes a raised surface look flat and heavy.
  2026-11-12, the user: "no, a soft shadow, not a border"
```

### Propose, then write

Show every candidate before writing any: the rules to add with the user's words beside each, the questions (each inferred reason, each unclear level), the conflicts, the checks, and what was skipped and why. Write only what the user approves. A wrong rule repeats in every later session, exactly as the mistake would have.

A new check that flags existing code is reported with the count. Fixing those is a separate, asked-for change.

When the record has grown, a pass over it proposes merges for duplicates, resolutions for contradictions and stricter wording for vague rules, under the same propose-then-write rule.
