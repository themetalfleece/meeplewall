---
title: Stress-testing a screen
tags: edge-cases, fixtures, content
---

## UI stress test

Demo data is chosen, usually without anyone noticing, to make a design look right: names that fit one line, counts that need no separator, every optional field filled. This procedure undoes that choice, one value at a time, before a user does.

Adapted from the `break-ui` skill in Emil Kowalski's skills (see `.agents/skill-lock.json`). This file owns the procedure and `worst-case-values` the values. `.agents/skills/ui-design/SKILL.md` lists the states a screen must have, `.agents/skills/ui-review/SKILL.md` is the audit that calls for this, and `.agents/skills/i18n/SKILL.md` has the formatting rules most of the fixes use. The `worst-case` review lens is a different thing: a sequence of events that makes a change fail, not data that makes a layout fail.

### Two ways to do it wrong

- **Nonsense data.** A name of 5,000 letter a's proves nothing, and the answer "that never happens" is correct. Every value is one a real person could produce, or the longest the backend accepts.
- **Stopping at long text.** Long names are the obvious break. The ones that ship are the two-letter name, the missing avatar, the count of exactly one, the empty list and the badge whose text was translated.

### Rules

- **Plausible or backed by the schema, never random.** Each value is a realistic example or the real limit from the validation schema, the database column or the API type. A field with no limit anywhere is a finding by itself. Where the form and the column disagree, the longer one arrives eventually, through an import or the API.
- **Change the data, not the component.** The worst case enters where the demo data does: the fixture, the seed, the props, the stubbed response. Editing markup or CSS to produce a break tests the edit.
- **One dataset carries many failures**, spread across its first rows as real data is: row one has the long name, row two the long address, row three the one-letter name. The first rows are what is on screen.
- **Use what the project already has, in this order**: the component's test fixtures, the seed data the end-to-end suite and the inspector's ground use (`.agents/skills/agent-app-check/SKILL.md`), a story-like page of states if the project keeps one, then a new fixture beside the existing ones, of the same type and shape.
- **Fixture addresses use reserved names** (`example.com`, `example.org`, `.test`), so nothing points at a real inbox or site. Never real customer data.
- **The worst-case fixture is kept.** It is the regression test the next time someone touches the component.

### Procedure

Run it on each component and screen the change touches.

1. **List every value the screen renders**, with its source, type, limit and whether it is optional. Include the ones people forget: counts in headings, relative times, badge and status text, labels that come from data, tooltips, images, and the length of the list itself.
2. **Pick the worst realistic value for each** from `worst-case-values`, and build one fixture. Add the three cases that are not one dataset: empty, exactly one (with every count at one), and the realistic maximum.
3. **Render it** through the fixture, at the component's real container width (a list in a sidebar is not a full-page list), then at 320 px and at the widest layout. Then at 200% zoom, in each colour scheme the product supports, and with `dir="rtl"` when right-to-left is in scope.
4. **Look for each failure under "What counts as broken"**, in screenshots you examine (`agent-app-check`). Without a browser tool, reason from the CSS and say which findings were seen and which inferred.
5. **Fix what breaks on the screens the task touches**, in the shared component or the primitive. A break with more than one right answer (truncate or wrap, what an empty role shows, paginate or virtualise) is a product decision: propose one and ask (`.agents/skills/agent-intake/SKILL.md`).
6. **Run every state again after the fix**, the demo data included. A fix for the worst case must not break the ordinary one.
7. **Leave a test where one can hold it** (`.agents/skills/testing/SKILL.md`): the initials, plural, formatting and truncation logic as unit tests with these values, and the layout as an end-to-end assertion, such as no sideways scroll at 320 px with the worst-case seed.

#### A switch between datasets, as an option

A development-only control, "Demo data / Worst case", with further positions for empty, one and the maximum, swaps the fixture where it is chosen and keeps the selection in the URL. It is worth building when a person will review the screen by hand. It is not required. If built: it never ships (a development-only route or a guard the production build removes), it is plain, it sits clear of the component, and switching is instant.

### What counts as broken

| What you see                                              | Usual cause                                         | Fix                                                                                                                |
| --------------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| An avatar or icon squashed into an oval                   | A flex child shrinking                              | No shrinking on avatars, icons and any fixed-size box                                                              |
| Text overflows its box                                    | A flex or grid child at its automatic minimum width | A zero minimum width on the text column, or `minmax(0, 1fr)` in a grid                                             |
| An email or URL runs past the edge                        | No break opportunity in the string                  | `overflow-wrap: anywhere` on that element                                                                          |
| A trailing menu or button pushed off the row              | The middle took all the room                        | A zero minimum width on the middle, no shrinking on the action                                                     |
| A badge wraps to two lines                                | The badge may shrink                                | No wrapping and no shrinking on the badge, and decide what yields                                                  |
| An avatar centred beside three lines of text looks adrift | Centre alignment on rows of varying height          | Align to the start once text can wrap                                                                              |
| The last row cut off mid-glyph                            | A fixed height with nothing to show there is more   | A visible scrollbar or a fade, and overflow that is meant                                                          |
| A heading breaks mid-word                                 | `word-break: break-all`                             | `overflow-wrap: anywhere`, which breaks only when it must                                                          |
| Wrong initials, or a replacement character                | Indexing into the string                            | Initials by grapheme (`Intl.Segmenter`), first and last word, suffixes skipped, an icon as fallback                |
| A lone dash or an empty line where a field was            | A placeholder rendered for a missing optional field | Leave the line out, or hold its height on purpose                                                                  |
| "1 members"                                               | A hand-written plural                               | The message format's plural syntax (`i18n`, "Messages")                                                            |
| `1284`, a long float, `NaN` or `undefined`                | A raw value rendered                                | The value objects and `Intl` formatting with the locale passed (`i18n`, "Formatting"), and a decided missing state |
| Digits jitter or columns misalign                         | Proportional figures                                | Tabular figures                                                                                                    |
| A translated label overflows its button                   | A fixed width                                       | Width from the content with a minimum, never a fixed width                                                         |
| Diacritics or tall scripts clipped                        | A tight line height with hidden overflow            | A looser line height, or no clipping on text boxes                                                                 |
| A broken-image icon                                       | No fallback for a failed load                       | Fall back to initials or an icon, in the same box, with `object-fit: cover`                                        |
| Truncated text nobody can read in full                    | An ellipsis and nothing else                        | The full value reachable by pointer and keyboard: the tooltip primitive, or the detail view                        |
| Scrolling a long list stutters                            | Every row rendered                                  | Virtualise or paginate, and say which                                                                              |
| Markup, entities or markdown shown raw, or run            | Escaping at the wrong layer                         | Escape once, at render. User data never goes into raw HTML (`.agents/skills/security/SKILL.md`)                    |
| An action only reachable on hover                         | A control revealed by hover                         | Visible on touch and on focus (`.agents/skills/accessibility/SKILL.md`)                                            |
| An icon, chevron or trailing action on the wrong side     | Physical left and right                             | Logical properties, and mirrored directional icons (`i18n`, "Layout")                                              |
| Content moves when the worst-case value loads or updates  | No reserved size                                    | `steady-layout`                                                                                                    |

#### Truncate, wrap or clamp

Every long string forces this choice. Make it per field, never globally.

- **Wrap** what the user needs in full to tell one thing from another: a name, a title in a detail view. Two lines is usual. Four means the column is too narrow.
- **Truncate at the end** secondary text whose start carries the meaning: a role, a description, a message preview.
- **Truncate in the middle** when items differ at their end: file names, emails on one long domain, paths, hashes. End truncation makes them identical.
- **Clamp to a number of lines** for previews in cards, so card heights stay predictable.
- **Never truncate** a number, an amount, a date or anything the user compares. Give it the room.

Truncation never hides meaning with no way to reach it.

### Grades

| Grade   | Meaning                                                                | In review                 |
| ------- | ---------------------------------------------------------------------- | ------------------------- |
| Broken  | Content unreadable, an action unreachable, or wrong data shown         | A finding                 |
| Ugly    | Readable and visibly wrong: a squashed avatar, a wrapped badge         | A follow-up               |
| Fragile | Fine today and one realistic step from breaking: no limit, no fallback | A follow-up, with the fix |

A finding names the field, the value that caused it, the width, what happened and the `file:line` of the fix. Also say which worst cases the component already handles, so the next change knows what not to touch.
