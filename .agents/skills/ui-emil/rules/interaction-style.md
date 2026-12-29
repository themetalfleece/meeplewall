---
title: The interaction-led style
tags: style, feel, restraint, typography, marketing
---

## The interaction-led style

**People choose a tool for how it feels, and the feel is made of details nobody names.** A press that answers at once, a popover that grows from its button, a sheet that can be caught mid-close, a number that does not jitter. Each is invisible alone. Together they are the difference a user notices without being able to say why.

- **Taste is trained, not a preference.** Study why a good interface feels right: slow its animations down, inspect its interactions, rebuild them.
- **When something works exactly as assumed, the user never thinks about it.** That is the goal, not a missed chance to impress.
- **Good defaults outrank options.** Most people never customise. The default timing, easing and look are the product.
- **Restraint is the main skill.** Most candidates for motion are rejected. Daily use argues for less motion, not more.
- **Interaction and visuals are designed together**, in a working prototype. Feel cannot be judged from a still or from code.

### The look

The look is restrained so that behaviour carries the character. The free rules set no palette, type pairings or page shapes: those come from the subject and the brand record, through `.agents/skills/ui-design/SKILL.md`. Every value becomes a token.

- **Colour.** Neutral surfaces and one accent.
- **Raised surfaces separate with a soft, semi-transparent shadow, not a solid border.** A solid border makes a raised surface read flat and heavy, and a shadow adapts to both colour schemes.
- **Type.** One family is enough. Numbers that change are tabular. The rest is under "Type details".
- **Materials.** Where floating chrome overlaps content, a translucent layer may replace an opaque bar, within the limits in `fluid-interfaces`.
- **Imagery.** The product's own interface, live. A real component beats a picture of one.

### Type details

Each value is a token of the type scale.

- **Tracking depends on size.** Large display text takes negative tracking, about -0.02em. Body stays near zero. Small text may take slightly positive tracking. One letter-spacing for every size is wrong somewhere.
- **Line height runs opposite to size**: tight on large headings, looser on body, looser again for scripts with tall marks.
- **Hierarchy is weight, size and line height as a set**, weight first, since it adds presence without taking room.
- **Layout grows with the user's text size.** A box that holds text has a `min-height`, never a fixed height (`ui-primitives`, "Typography lives in CSS").

### The character of its motion

`motion-mechanics` has the rules. This style sits at the short end of each band, spends motion where the user acts (press, drag, open, dismiss, reorder), and lets almost nothing play by itself. Judge it in slow motion, and again the next day.

### A marketing page in this style

`.agents/skills/ui-marketing/SKILL.md` still applies.

- **A quiet layout**: one column or a simple split, generous space, few type sizes, neutral colour with one accent.
- **The hero is the product itself**: the real interface, or one live component the visitor can press, drag or type into. Never a drawn stand-in.
- **Motion demonstrates the product.** An animation shows how a feature works, or it is not there.
- **A set piece is a thing to play with**: a sheet to drag, a toast to trigger, a value to scrub. `ui-marketing` says how many. The rest is still.

### Copy

- **Specific labels beat safe ones.** Name a destination for what it holds ("Library"), not an umbrella ("Home").
- **Plain language, fewer steps.** If a control needs a label to explain it, its position is wrong.
- **Counts and times read as a person would say them**: a real plural, "just now", and an absolute date once a relative one is more than about a week old (`.agents/skills/i18n/SKILL.md`).
- **Feedback is one of four kinds**: status, completion, warning, error. Each meaningful action gets the one it needs and no more.
