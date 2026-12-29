---
name: ui-review
description: >-
  Read after building or changing a component, page or CSS module and before
  the self-review, when asked to review a UI, when a screen looks generated or
  generic, and as the lens-reviewer on the interface-review lens. The interface
  pass: forms, motion, content under stress, navigation state, touch, theming
  and hydration in the code, what only the rendered page can show, leftovers
  of unplanned code, and generated-looking defaults. Says which of Emil's
  review skills runs beside it. Full accessibility work is `accessibility`.
upstream: vercel-labs/web-interface-guidelines
---

# UI review

Run this against every interface change, on the changed files. `.agents/skills/ui-design/SKILL.md` covers what the design should be, and `.agents/skills/ui-primitives/SKILL.md` how it is built. This is the audit after both.

**Then run Emil's review**, from the set this checkout has (`.agents/skills/ui-emil/SKILL.md`). With the paid skills: `emil-ui-review` over the diff, `emil-review-animations` when it changes motion, and `emil-unslop-design` for a new or restyled screen. Without them, the free tells below. The checks in this file apply either way.

The code checks are adapted from Vercel's Web Interface Guidelines (see `.agents/skill-lock.json`). Many of them are already met by using a primitive from the UI package. A check that a primitive fails is fixed in the primitive, once.

## Check in the code

### Accessibility and focus

`.agents/skills/accessibility/SKILL.md` owns these. The quick pass: every control has a name and is a native element or a primitive, focus is visible and never removed without a replacement, a dialog traps focus and returns it, and async updates are announced. Anything beyond that, go to the skill.

### Forms

- Inputs have a meaningful `name`, the right `type` and `inputmode`, and `autocomplete`.
- Never block paste. Turn spellcheck off for emails, codes and usernames.
- A checkbox or radio and its label are one hit target.
- The submit button is enabled until the request starts. While it runs, the button stays focusable (`aria-disabled`, not `disabled`, which drops focus to the page), shows progress and ignores a second press. A double submit is harmless on the server too (`server-concurrency` in `.agents/skills/agent-review-lenses/SKILL.md`).
- Errors appear beside their field, and submitting focuses the first one.
- Leaving with unsaved changes warns first.

### Motion

`.agents/skills/ui-emil/SKILL.md` has the values and the rest of the review. The quick pass:

- Each state change the user causes animates, except keyboard actions, row hovers and what is seen dozens of times a session.
- Durations and curves are motion tokens, and an exit is shorter than its entrance.
- `transition` lists its properties, and only `transform` and `opacity` move things.
- Pressable elements have an `:active` state. Hover movement is gated to fine pointers.
- The next input can interrupt an animation, and nothing waits for one to finish.
- Under `prefers-reduced-motion` the movement is removed, not only shortened.
- Motion that plays by itself for more than a few seconds can be paused.

### Content under stress

- Every text container handles long content: truncation, clamping or wrapping, chosen on purpose. A flex child that should truncate has `min-width: 0`.
- Empty strings and empty arrays render an empty state, not a broken layout.
- Numbers in a column use tabular figures. Headings use balanced wrapping.
- Loading text and truncation use the ellipsis character.

### Images and performance

- An image has explicit dimensions and loads lazily below the fold. The largest element above the fold follows `.agents/skills/performance/SKILL.md`.
- A list of more than a few dozen items is virtualised or paginated.
- No layout reads during render.

`.agents/skills/react-performance/SKILL.md` has the rendering rules.

### Navigation and state

- State a user would want to share or return to is in the URL: filters, tabs, pagination, an open panel.
- A destructive action asks for confirmation or offers undo.

### Touch and layout

- Touch targets aim for 44 pixels and never go under 24. `touch-action: manipulation` is set on controls.
- A modal, drawer or sheet contains its overscroll.
- A gesture has a tap or keyboard alternative.
- Full-bleed layouts respect the safe-area insets. No accidental horizontal scroll at the narrowest supported width.

### Theming and locale

- A dark theme sets `color-scheme`, so native controls and scrollbars follow.
- Colours come from tokens. A hardcoded colour is a rule violation (`AGENTS.md`).
- Dates, numbers and amounts are formatted as `.agents/skills/i18n/SKILL.md` says, never by hand.

### Hydration

- An input with `value` has `onChange`, or uses `defaultValue`.
- Anything rendered from the current time, the locale or the viewport is guarded against a server and client mismatch.

## Check in the rendered page

The code cannot show these. Open the changed screens (`.agents/skills/agent-app-check/SKILL.md`) and look.

- **Each state** the design lists: loading, empty, one, many, error, no permission.
- **Worst-case data.** The longest name, a number with many digits, a missing image, a list of hundreds, a language with longer words. `.agents/skills/ui-emil/SKILL.md` names the full set.
- **Widths.** The narrowest supported, a tablet width, and a wide desktop.
- **Each colour scheme** the product supports.
- **Keyboard only.** Reach and operate every control, in a sensible order, with focus always visible.
- **Slow network.** What shows before data arrives, and whether the layout shifts when it does. `.agents/skills/ui-emil/SKILL.md` says where to look for the cause.
- **Console.** No errors, hydration warnings or failed requests.

## Check the composition

Hold each changed page against "Composition" in `ui-design`:

- It sits in the shared page frame and sets no outer width or margin of its own.
- The eye lands first on what matters most, and there is one primary action.
- Blocks share their edges; repeated labels, values and controls align.
- Spacing groups related things, and the steps match neighbouring pages.
- A form is one centred, narrow column; a detail page's main content comes first when stacked.
- No brand value (colour, typeface, radius, shadow, width) is written outside the UI package.

## Check for code leftovers

A screen can look right and still be built like a draft. These mark code that was generated and never read.

- **Dead variants.** A variant, size or prop no caller passes, or a component nothing renders. Search for the prop's name across the tree. Delete it. A variant is added when a screen needs it.
- **Inline styles, and literals where tokens exist.** Search `style={{`, and hex colours, `px` lengths, `z-index: 9999` and `!important` in the changed stylesheets. Use the token or the primitive's prop.
- **A component that reimplements a primitive.** A local button, card, dialog, dropdown or tooltip, or a `div` with `onClick`, where the UI package has one. Use the primitive. When it lacks what the screen needs, it gets a variant there (`ui-primitives`).
- **Wrapper soup.** Nested `div`s that each carry one flex property. Use the layout components.
- **Near copies.** Two components, or two blocks of CSS, that differ in one value. Search sibling files before writing one (`.agents/skills/shared-libraries/SKILL.md`).
- **Commented-out blocks, and comments that narrate the change.** "New improved version", "updated per feedback". Delete both (`writing-style`, "Comments").
- **Generic names.** `CardV2`, `NewHeader`, `ImprovedList`, `Component2`, `handleClick2`, `data`, `temp`, and a `wrapper` or `container` class in every module. Name a thing for what it is in the product, in the glossary's word (`.agents/skills/specs/SKILL.md`).
- **Unused pieces.** A class in a CSS module no markup uses, an imported icon nothing renders, a state variable nothing reads.
- **Defensive noise.** Optional chaining and fallbacks on values the types say exist, and a `catch` that swallows the error. `.agents/skills/typescript-style/SKILL.md` has the rules.

## Check for generated-looking defaults

Two of these are never allowed, whatever the direction:

- **Invented facts. Never allowed.** A metric, a testimonial, a customer logo, a rating or a count that nobody supplied. Remove it, or ask the user for the real one.
- **A control that reports what did not happen. Never allowed.** A form that shows "Sent" with no request behind it, `href="#"`, an empty `onClick`, a handler that only logs. Search `href="#"`, `() => {}` and `console.log` in components. Wire it, disable it with a reason, or remove it.

The visual, structural, copy and motion tells come from Emil's unslop skill, or from the free list when the paid set is absent:

- `design-tells` - what to search for in the diff, what only the rendered page shows, and the looks a model falls into

**A tell is allowed when the user or the brand record called for it.** The list forbids spending an open choice on a default. On a marketing page, `.agents/skills/ui-marketing/SKILL.md` says what is relaxed.

**A finding names the tell, the place and the fix.** "Looks generic" is not a finding. As a reviewer, a named tell is a follow-up unless it misleads the user or breaks a rule another skill makes a finding. Anything about the look that no list names is taste, and taste is not reported.

## Reporting

In the implementing session, fix what fails on the screens the task touches. That includes a state, a width or a colour scheme the task did not mention: a screen you changed is yours to leave working. An improvement beyond that, such as restyling a screen, changing a token or fixing a neighbouring screen, is proposed to the user with a screenshot and not made unasked. As a reviewer, report `file:line` findings in the `agent-code-review` format. A check that needs the rendered page and could not be run is named as not run, never passed over.
