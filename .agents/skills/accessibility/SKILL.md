---
name: accessibility
description: >-
  Read before building or changing an interactive component, form, dialog,
  menu, table, navigation, media or page structure, before writing a custom
  control where a native element or a UI primitive exists, and for any
  accessibility, WCAG, keyboard or screen-reader question. Holds the standard,
  WCAG 2.2 AA: names and roles, keyboard and focus, forms, colour and motion,
  the full criterion checklist, and how to test. The quick pass after an
  interface change is `ui-review`.
upstream: addyosmani/web-quality-skills
---

# Accessibility

The standard is WCAG 2.2 at level AA unless the project's spec sets another. Every feature meets it when it ships. It is not a later pass, because retrofitting focus order and semantics into finished components costs more than building them in.

Most of this is satisfied by using a primitive from the UI package and a native element. `.agents/skills/ui-primitives/SKILL.md` says which exists. A primitive that fails a rule here is fixed in the primitive.

## Rules

The body of this skill is how to build. The rule file is the list to check a change against.

- `wcag-checklist` - every WCAG 2.2 A and AA criterion that applies to a web app, one line each

The checklist is adapted from the WCAG reference in Addy Osmani's web-quality skills (see `.agents/skill-lock.json`).

## Native first

**Use the element that already does the job.** A `<button>`, `<a href>`, `<input>`, `<select>`, `<details>`, `<table>` or `<label>` brings its role, keyboard behaviour and focus handling. ARIA added to a `<div>` describes behaviour you then have to write and keep correct. Where the UI package ships a primitive for the job, such as its modal, use the primitive: it is where the trap, the stacking and the focus return are already solved.

Add ARIA only for what HTML cannot express, and follow the ARIA Authoring Practices pattern for that widget in full: its roles, its states and its keys. Half a pattern is worse than none, since it promises behaviour that is not there.

## Known requirements, listed before building

**A task that builds or substantially changes an interactive component lists its requirements in the decision record before anyone builds it** (`.agents/skills/agent-intake/SKILL.md`, "The decision record"), **and the implementer writes a test for each one before review.** A requirement the pattern already states is not a review finding waiting to happen: it is known, so it is built and proved up front. The list has two parts:

1. **The WAI-ARIA Authoring Practices pattern** for the widget (combobox, listbox, menu, dialog, tabs, disclosure, grid and so on): every role, state and key it names, one line each.
2. **This skill's own rules, each answered for this component:**
   - **Keys.** Each key the pattern names, and what Enter does inside a form: a key the widget consumes, such as Enter picking an option or pressed with nothing highlighted, never submits the form.
   - **Focus during async work.** Never disable the focused control while a request runs: it drops focus to the page. Keep it focusable (`aria-disabled`, `readOnly`) and say it is busy. Say where focus lands after success, failure and removal.
   - **Live announcements.** The text announced for pending, success, failure and each result count, and that each is said once.
   - **Pointer cancellation** (WCAG 2.5.2). Act on release (`click`), never on press, so a press dragged off the target does nothing.
   - **Forced colours.** How the active, selected, disabled and focused states stay distinct when the system colours replace the page's (`Highlight`, `GrayText`, `Canvas`), with no state left to colour alone.
   - **The active item stays in view.** A highlight moved by the arrow keys scrolls its item into view, on a phone as on a desktop.
   - **Narrow widths.** At 320 px, with the longest realistic text in each locale, nothing overflows, clips or scrolls the page sideways, and opening the widget does not shift the layout around it.

**Each listed requirement gets its end-to-end assertion before the first review round**, in the browser and not only in a unit test: focus kept after each async action, Enter, Escape, the active option scrolled into view, forced colours. The `app-inspector` then confirms them rather than discovering them one round at a time.

For scale, in one measured nine-round loop over a combobox, five rounds each found one of these: Enter submitting the form, the active option off screen, forced colours, picking on press, and focus dropped by disabling the focused control, three times in three controls. Each was a known requirement of the pattern or of this skill.

## Names, roles, states

- Every control has an accessible name: its visible text, a `<label>`, or `aria-label` for an icon-only control. The accessible name contains the visible label, so voice control works. When part of a name is visually hidden, put the space between the parts in the visible text: axe's `label-content-name-mismatch` reads only what is on screen, and a space inside the hidden span joins the words beside it.
- An image has `alt` saying what it conveys, or `alt=""` when it is decoration. An icon beside text is hidden from assistive technology.
- State is exposed, not only styled: `aria-expanded`, `aria-selected`, `aria-current`, `aria-pressed`, `aria-invalid`, `disabled`.
- A region that updates without a navigation, such as a toast, a validation message, a result count or a loading state, is announced through a live region. Polite for most. Assertive only for what blocks the user.
- Each page has one `<main>`, landmarks for navigation and footer, one `<h1>`, and headings that nest in order.
- The document has `lang`. A passage in another language has its own.

## Keyboard

- Everything a pointer can do, a keyboard can do, in an order that follows the layout.
- Focus is always visible, with enough contrast against what is behind it, and never hidden under a sticky header or an overlay.
- No positive `tabindex`. `tabindex="0"` only on a custom control that has its keys implemented. `tabindex="-1"` for a target focused by script.
- No trap, except a modal dialog, which keeps focus inside, makes the page behind it inert, closes on Escape, and returns focus to what opened it.
- A composite widget (a menu, tabs, a listbox, a grid) is one tab stop, with arrow keys inside.
- A skip link to the main content is the first focusable thing on a page.
- A gesture that needs a drag, a swipe or several fingers has a single-pointer and keyboard alternative.

## Focus is managed on purpose

- Opening a dialog, a drawer or a popover moves focus into it. Closing returns it.
- Deleting or removing the focused item moves focus to a sensible neighbour, never to the top of the page.
- After a client navigation, focus and the announced title reflect the new page. Give every route its own title: it is what is announced, by `TabTitle` here and not by Next's announcer, which names the page just left when both are pages of one route.
- Content inserted above the user's position does not steal focus or scroll.
- **Every async action says what happened.** A pending state ("Saving…"), a success and a failure are each announced, and a failed submit moves focus to its error. Write this into the action's state table (`.agents/skills/ui-design/SKILL.md`, "One state table per async action") before building the component.

## Forms

- Every field has a visible label tied to it. A placeholder is not a label.
- Required fields and the expected format are stated in text before the user submits. A field that may be left empty says "(optional)" when most of the form is required, and a hint about a field's limit is tied to it with `aria-describedby`.
- An error is text beside its field, tied to it with `aria-describedby`, and the field is `aria-invalid`. On submit, focus goes to the first error, or to a summary that links to each.
- Never signal an error or a state by colour alone.
- Set `autocomplete` on personal-data fields. Do not block paste. Do not require re-typing what was already entered, and offer an alternative to a memory or puzzle test at sign-in.
- A time limit can be extended, and a session about to expire says so.

## Seeing it, motion and media

The thresholds are in `wcag-checklist`: contrast (1.4.3, 1.4.11), zoom and reflow (1.4.4, 1.4.10), text spacing (1.4.12), target size (2.5.8), hover content (1.4.13), flashing and moving content (2.2.2, 2.3.1), captions and audio description (1.2.x). What the checklist does not say about building them:

- Check contrast in every colour scheme and every state, disabled excepted.
- Do not fix heights on text containers, or increased text spacing clips.
- Honour `prefers-reduced-motion` by removing or replacing movement, not by shortening it.
- Media does not autoplay with sound.

## Testing

Automated tools can test only a minority of the success criteria, and none of the ones about meaning. Passing them is necessary and proves little.

1. **Automated.** Run the project's lint rules for JSX accessibility, and an axe or Lighthouse accessibility audit on each changed route in the running app (`.agents/skills/agent-app-check/SKILL.md`). Zero violations.
2. **Keyboard.** Unplug the mouse in spirit: tab through the changed screen, operate every control, open and close every overlay, and watch where focus is at each step.
3. **The accessibility tree.** Read the browser's accessibility snapshot of the changed screen. Every control should have a role and a name that make sense read alone, with no "button" or "link" lacking a name. A snapshot can leave a state out when it is false: Playwright's prints `[pressed]` only for a pressed toggle. Check a state with an assertion on its attribute, in both positions.
4. **Zoom and reflow.** 200% zoom, then a 320 pixel viewport, then the WCAG text-spacing overrides applied.
5. **Reduced motion, each colour scheme, and forced colours**, emulated.
6. **A screen reader**, when a person is available to run one. An agent cannot. Say so.

A component test finds elements by role and accessible name, the way a user does, not by class name or test id. That makes the test an accessibility check as well.

Report each criterion you looked at in one of three grades, and never let the second or third read as the first:

- **Verified.** A tool or a direct observation showed it holds.
- **Flagged.** The code suggests it holds or fails, and nothing was observed. A live region existing is this grade. That it announces is not shown.
- **Needs a person.** Only assistive technology or human judgement can tell: whether alt text is meaningful, whether a screen reader announces a change, whether instructions make sense.

Checking one route is a scan of that route, not an audit of the product. Say which routes were covered.

If the session has a browser-debugging skill for accessibility, follow its procedure for the audit, the console's issue list and the tab walk.

## What needs asking

The conformance level if the spec does not state one, the wording of labels, errors and alt text for meaningful images, and any place where the design as specified cannot meet a rule here. Raise that conflict at intake. Do not ship the violation and do not silently change the design.
