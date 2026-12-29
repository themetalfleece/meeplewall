---
title: Accessibility review
tags: review, accessibility, keyboard, forms
---

## Accessibility review

Read `.agents/skills/accessibility/SKILL.md`, its `wcag-checklist` rule and `.agents/skills/ui-primitives/SKILL.md`, then read every component, page and stylesheet the diff changes. Walk the checklist once at the end for criteria the questions below did not reach.

For each interactive thing the diff adds or changes, answer from the code:

- **What element is it?** A non-native element with a click handler is a finding. So is a custom widget with part of its ARIA pattern.
- **What is its name?** Find the text, label or `aria-label`. An icon-only control without one is a finding.
- **How does a keyboard reach and operate it?** Find the key handling for anything that is not a native control.
- **What does it do to focus?** For each overlay the diff adds: where focus goes on open, what closes it, where focus returns. For each removal of an item: where focus lands.
- **How is its state exposed?** A state shown only by a class or a colour is a finding.

For each form: a label per field, errors tied to fields, and what happens to focus on a failed submit.

For each stylesheet: a removed outline with no replacement, a fixed height on a text container, a colour that is not a token, motion with no reduced-motion handling, and a target smaller than the minimum.

For each page: one `<main>`, one `<h1>`, a title of its own.

You have no browser, so you cannot measure contrast or watch focus. List under "Follow-ups" the checks from the skill's "Testing" section that this change calls for.

A rule a primitive already satisfies is not re-raised at each call site. A primitive that fails one is a single finding against the primitive.
