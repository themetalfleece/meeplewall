---
title: Hand-built drag and swipe gestures
tags: motion, gestures, drag, swipe
---

## Hand-built drag and swipe gestures

A gesture has two phases. While the pointer is down the element is the pointer. Once it lifts, physics finishes the move. Mixing the two is what makes a drag trail the finger or jump on release.

- **While the pointer is down, position follows it one to one**, with no easing, spring or transition. Write `transform` on the dragged element or set a motion value.
- **On release, a spring seeded with the release velocity finishes the move.** A CSS-only part uses a transition. Never keyframes on anything a gesture touches.
- **Dismiss on distance or on velocity.** A flick faster than about 0.11 px per ms dismisses whatever the distance. Below both thresholds it returns fast.
- **Rubber-band at a boundary**: past the edge the element moves a fraction of the drag (`dragElastic` near 0.2), never a hard stop.
- **Capture the pointer once the drag starts, ignore further touch points, and set `touch-action` for the drag axis**, so the drag survives leaving the element and the browser does not scroll against it.
- **Derive linked values from drag progress** (an overlay's opacity from the sheet's offset), so they stay in step when the gesture reverses.
- **A gesture has a tap or keyboard alternative** (`.agents/skills/accessibility/SKILL.md`).
- **A release may settle with a bounce** (`ui-emil`, "Bounce and pending feedback"). A smaller element needs more of it to read the same.
- **No transition while the pointer is down.** On a CSS-driven part, turn the transition off for the dragging state, or the element trails the finger.
- **A hold gesture fills on `linear` and cancels fast on ease-out.** The fill shows time passing, and any other curve misstates how much is left.
- **Under reduced motion the direct drag stays** and momentum, bounce and decoration around it go.
- **Test on a real phone.** Trackpad emulation misreports touch, and a 60 Hz monitor hides roughness a 120 Hz phone shows.
