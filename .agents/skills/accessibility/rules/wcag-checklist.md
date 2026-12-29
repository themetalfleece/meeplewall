---
title: WCAG 2.2 A and AA checklist
tags: accessibility, wcag, checklist
---

## WCAG 2.2 A and AA checklist

One line per success criterion that applies to a web app, grouped by principle. The number is the criterion, so a finding can cite it. The wording is a working summary: the specification at w3.org is the authority when a case is unclear.

Criterion 4.1.1 Parsing was removed in 2.2 and is not checked.

### Perceivable

- **1.1.1 Non-text content.** Images, icons and controls have a text alternative, empty for decoration.
- **1.2.1 Audio-only and video-only (prerecorded).** Audio-only has a transcript. Video-only has a text or audio alternative.
- **1.2.2 Captions (prerecorded).** Prerecorded video with sound has captions.
- **1.2.3 Audio description or media alternative (prerecorded).** Prerecorded video has an audio description or a full text alternative.
- **1.2.4 Captions (live).** Live video with sound has captions.
- **1.2.5 Audio description (prerecorded).** Prerecorded video has an audio description. This is the AA requirement, and a text alternative no longer satisfies it.
- **1.3.1 Info and relationships.** Structure shown visually is in the markup: headings, lists, tables with header cells, grouped fields with a legend, labels tied to inputs.
- **1.3.2 Meaningful sequence.** DOM order matches the reading order.
- **1.3.3 Sensory characteristics.** Instructions do not rely on shape, colour, size or position alone ("the green button on the right").
- **1.3.4 Orientation.** Nothing is locked to portrait or landscape without need.
- **1.3.5 Identify input purpose.** Personal-data fields carry the matching `autocomplete` value.
- **1.4.1 Use of colour.** Colour is never the only signal for a state, an error or a link in text.
- **1.4.2 Audio control.** Audio that plays by itself for more than three seconds can be stopped.
- **1.4.3 Contrast (minimum).** 4.5:1 for text, 3:1 for large text.
- **1.4.4 Resize text.** Usable at 200% zoom.
- **1.4.5 Images of text.** Text is text, not a picture of it, logos excepted.
- **1.4.10 Reflow.** No two-way scrolling at 320 CSS pixels wide, data tables and maps excepted.
- **1.4.11 Non-text contrast.** 3:1 for control boundaries, states and meaningful graphics.
- **1.4.12 Text spacing.** Nothing clips or overlaps with line height 1.5, paragraph spacing 2, letter spacing 0.12 and word spacing 0.16 times the font size.
- **1.4.13 Content on hover or focus.** Dismissible, hoverable and persistent.

### Operable

- **2.1.1 Keyboard.** Every function works from a keyboard.
- **2.1.2 No keyboard trap.** Focus can always leave, a modal dialog through its close.
- **2.1.4 Character key shortcuts.** A single-key shortcut can be turned off or remapped, or works only on focus.
- **2.2.1 Timing adjustable.** A time limit can be turned off, adjusted or extended.
- **2.2.2 Pause, stop, hide.** Moving, blinking or scrolling content that starts by itself and lasts over five seconds can be paused, stopped or hidden. Content that updates by itself can be paused or its frequency controlled, whatever its duration.
- **2.3.1 Three flashes.** Nothing flashes more than three times a second.
- **2.4.1 Bypass blocks.** A skip link or landmarks get past repeated content.
- **2.4.2 Page titled.** Each page has a title that describes it.
- **2.4.3 Focus order.** The tab order preserves meaning.
- **2.4.4 Link purpose.** A link's text, with its context, says where it goes. No bare "click here" or "read more".
- **2.4.5 Multiple ways.** More than one way to find a page: navigation, search, a sitemap.
- **2.4.6 Headings and labels.** They describe their content.
- **2.4.7 Focus visible.** The focus indicator can be seen.
- **2.4.11 Focus not obscured.** The focused element is not entirely hidden by sticky or overlaid content.
- **2.5.1 Pointer gestures.** A path or multi-point gesture has a single-pointer alternative.
- **2.5.2 Pointer cancellation.** Actions fire on release, not on press, and can be aborted by moving away.
- **2.5.3 Label in name.** The accessible name contains the visible label.
- **2.5.4 Motion actuation.** Anything triggered by moving the device has a control alternative and can be disabled.
- **2.5.7 Dragging movements.** A drag has a single-pointer alternative without dragging.
- **2.5.8 Target size (minimum).** 24 by 24 CSS pixels. A smaller target passes when a 24 pixel circle centred on it touches no other target and no other target's circle. Exempt: a link inside a sentence, a control the browser sizes, a target with an equivalent that does meet the size, and a size that is essential or legally required.

### Understandable

- **3.1.1 Language of page.** `lang` on the document.
- **3.1.2 Language of parts.** `lang` on a passage in another language.
- **3.2.1 On focus.** Focusing an element does not change context.
- **3.2.2 On input.** Changing a field does not submit or navigate without warning.
- **3.2.3 Consistent navigation.** Repeated navigation keeps its order across pages.
- **3.2.4 Consistent identification.** The same function has the same name and icon everywhere.
- **3.2.6 Consistent help.** Help or contact, where offered, sits in the same place on each page.
- **3.3.1 Error identification.** An error is described in text and its field identified.
- **3.3.2 Labels or instructions.** Fields have labels, and format requirements are stated up front.
- **3.3.3 Error suggestion.** When a fix is known, the message says it.
- **3.3.4 Error prevention.** A legal, financial or data-deleting submission can be reviewed, confirmed or reversed.
- **3.3.7 Redundant entry.** Information already given in a process is not asked for again.
- **3.3.8 Accessible authentication (minimum).** Sign-in needs no memory or puzzle test without an alternative. Password managers and paste work. Recognising objects or one's own content is allowed.

### Robust

- **4.1.2 Name, role, value.** Every control exposes its name, role and state, and custom ones update them.
- **4.1.3 Status messages.** Status changes are announced without moving focus.
