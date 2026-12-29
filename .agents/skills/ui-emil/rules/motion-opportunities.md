---
title: Where motion is missing, and where to remove it
tags: motion, audit, restraint, delight
---

## Where motion is missing, and where to remove it

A state change the user causes animates by default (`motion-mechanics`). The habit here is restraint within that default: a short list of motion that earns its place, and a readiness to delete. Sometimes the best animation is none.

### The four questions

Every candidate for added motion passes all four, in order. Most fail.

1. **Frequency.** How often will one user see it? The table in `motion-mechanics`, "The default is motion", decides. A keyboard-initiated action is a disqualifier, not a judgement call.
2. **Purpose.** Name it in one of these words, or reject it:
   - feedback: the interface heard the user;
   - spatial consistency: where something came from or went;
   - state indication: a state change made readable;
   - preventing a jarring change: a bridge over content that would jump;
   - explanation: showing how a feature works, on marketing and onboarding only;
   - delight: only at the rarely seen tier.
3. **Speed.** It works inside the duration band for its interaction. A moment that only works as a slow, showy animation fails.
4. **Function.** Data the user is reading or acting on does not move for style. A decorative pointer-tracking effect belongs on a marketing page, never on a chart in a product.

"It looks good" is not a purpose. Report what was rejected and which question rejected it: that list is what separates a judgement from a wish list.

### Where to look

Each is a known place where motion is missing:

| Seam               | What to look for                                                                                       | What it usually needs                                           |
| ------------------ | ------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| Feedback gaps      | A pressable element with no press state. A destructive action behind a plain click                     | The press scale. A hold-to-confirm fill where a slip is costly  |
| Jumping state      | Content that swaps, appears or vanishes at once: a conditional render, an accordion, a list item added | An enter and exit, or a crossfade                               |
| No spatial story   | A panel, popover or menu with no connection to its trigger                                             | Growth from the trigger                                         |
| Group entrances    | A grid or list that appears all at once on a page seen occasionally                                    | One short, non-uniform stagger (`choreography-roles`)           |
| Gesture seams      | A draggable element that snaps with no physics                                                         | A spring on release, velocity dismissal, resistance at the edge |
| The delight budget | First run, an empty state, a success or completion, rendered flat                                      | The one place a longer beat or a little bounce is welcome       |

Searches that find them: conditional renders with no transition, click handlers on elements with no active style, disclosure markup, drag handlers, mapped lists that gain items, empty and success components.

Keep the result short: five to seven for a whole product, fewer for one screen, ordered by how much each improves the feel for its cost.

### What to remove

The strongest fix is often deletion. Remove:

- any animation on a keyboard shortcut, a command palette, or focus moving;
- motion on a row, a tab's content or core navigation the user passes dozens of times a session;
- the fade-in on every section;
- the delay and the animation on every tooltip in a group after the first;
- decoration on a dense, functional screen;
- one bouncy component in a crisp product.

### Auditing existing motion

When asked to improve how a product moves, read it in this order and report by how much each finding harms the feel:

| Category               | The usual finding                                                                                                    |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Purpose and frequency  | Motion on a high-frequency or keyboard action                                                                        |
| Easing and duration    | Ease-in, a weak built-in curve on deliberate motion, a duration past its band                                        |
| Physicality and origin | An entrance from nothing, a popover growing from its centre, no press state                                          |
| Interruptibility       | Keyframes on something triggered rapidly, a gesture finished by a fixed tween, the same timing for press and release |
| Performance            | A layout property animated, `transition: all`, per-frame work on the main thread                                     |
| Accessibility          | Movement with no reduced-motion handling, ungated hover movement, reduced motion that removed all feedback           |
| Cohesion and tokens    | Several hand-typed curves that nearly match, a personality that differs between components                           |
| Missed opportunities   | The seams above, at most four                                                                                        |

The values and limits for each are in `motion-mechanics`. Three grades: feel-breaking (wrong easing, motion on frequent actions, dropped frames), noticeably off (wrong origin, not interruptible, no reduced motion), and polish (a stagger, a masked crossfade, token consolidation).

Before reporting, read the cited code again. A motion decision the brand record or a comment documents as deliberate is respected, not reported. A centred dialog and a longer marketing animation are correct.

**Know the product's personality first.** A crisp tool earns fewer and subtler suggestions than a playful consumer product. "The motion here is already right" is a valid result.
