---
title: Fluid interfaces
tags: gestures, springs, momentum, materials
---

## Fluid interfaces

Ideas from Apple's design talks, translated to the web. An interface feels alive when motion starts from the current on-screen value, takes the user's velocity, projects momentum forward and can be grabbed and reversed at any instant. `motion-mechanics` and `hand-built-gestures` hold the mechanics. This file adds what they do not say.

**Use the headless part first.** A drawer, sheet, slider or reorderable list from the UI package's primitives already solves the gesture, the focus and the keys (`.agents/skills/ui-primitives/SKILL.md`). The rules below shape how it is configured and styled, and apply in full to a gesture no part covers.

### Response

- **Latency is the first thing a user feels.** Audit the input path for debounces, timers, waits on a transition and tap delay. Anything there that is not essential is a regression.
- **The press state shows on pointer down.** The action commits on release, and a press dragged away and back still counts while it stays within a small margin of the target. Feedback on press and action on release are both required (`.agents/skills/accessibility/SKILL.md`, pointer cancellation).
- **Feedback runs during the interaction, not at its end.** A drag, a slider and a sheet update with the pointer the whole way.

### Direct manipulation

- **The element stays under the finger, at the point where it was grabbed.** Snapping its centre to the pointer on grab breaks the illusion at once.
- **Keep a short history of positions and times**, the last few moves, so the release velocity is known.
- **Wait for a small movement, about 10 px, before deciding a drag's direction**, then track one to one.
- **Recognise every plausible gesture from the first move and cancel the losers once intent is clear.** A recogniser that only reports a finished swipe throws away the tracking that feedback needs.
- **Pay for double-tap detection only where a double tap exists.** It delays every single tap.

### Interruptibility

The most important principle here: the thought and the gesture happen in parallel.

- **No transition locks input.** A closing sheet the user grabs again follows the finger. It does not finish closing first.
- **A new animation starts from the value on screen, never from the logical target.** Starting from the target causes a visible jump.
- **A reversal carries velocity through.** Replacing one animation with another at a reversal makes the element hit a wall. A spring that retargets from its current velocity avoids it.
- **Two-dimensional motion uses one spring per axis.** One spring on the distance loses step when the axes have different velocities.

A CSS transition retargets from its current value, so a headless part built on transitions is used as it is. A hand-built gesture finishes with a spring. Keyframes never touch anything a gesture can reach.

### Springs

Think of a spring by two numbers, not three: how much it overshoots, and how fast it responds. The `bounce` and `duration` options of the motion engine map closely to them.

| Interaction                            | Overshoot                | Response     |
| -------------------------------------- | ------------------------ | ------------ |
| Default for interface motion           | None (critically damped) | About 0.35 s |
| Moving or repositioning an element     | None                     | About 0.4 s  |
| A drawer or sheet released from a drag | Slight                   | About 0.3 s  |
| Rotation, a flick, a throw             | Slight                   | About 0.4 s  |

- **Overshoot needs a force behind it** (`ui-emil`, "Bounce and pending feedback"). On a menu that only opened it reads as wrong. On a card the user flicked it reads as right.
- **A spring has no fixed duration.** Its settle time follows from its parameters, so its values live in the motion tokens as a named spring, not as a duration.
- **Smaller elements need more bounce to read the same**, and a large surface with the same bounce looks heavier. Tune per size.

### Velocity and momentum

- **The release animation starts at the finger's exact velocity**, so there is no seam between dragging and animating. Check which form the spring API wants: absolute velocity, or velocity divided by the remaining distance.
- **Snap to where the gesture is going, not to where it was released.** Project the resting point from the release velocity, as scroll deceleration does, and choose the snap point nearest the projection. The projection is the velocity in px per ms, times `d / (1 - d)`, with a deceleration rate `d` near 0.998. A flick then throws the element.
- **Intermediate frames point at the outcome.** A thing that grows toward the finger tells the user where it is going before it arrives.

### Spatial consistency and boundaries

- **What left one way returns from there.** In from the inline end and out through the bottom reads as two different objects (`motion-mechanics`, "Enter and exit").
- **At an edge, resist more the further the drag goes.** A hard stop reads as frozen. Rising resistance reads as responsive, with nothing further there.
- **Very fast motion may blur or stretch slightly** to carry its speed. Keep it within the blur limit in `motion-mechanics`.

### Materials and depth

An option for a direction that chooses translucent chrome. It is never required.

- **A translucent layer is for floating, functional chrome** (a toolbar, a navigation bar, a sheet) with content scrolling beneath, in place of an opaque bar that takes a fixed strip.
- **Weight shows hierarchy.** Heavier materials separate structural regions. Lighter ones draw the eye to controls. Never stack one light translucent surface on another: legibility collapses.
- **A larger surface reads as thicker**: more blur and a deeper shadow than a small chip.
- **Dim to focus, separate to keep flow.** A modal task takes a dimming layer and pushes the background back. A parallel, non-blocking panel takes translucency and offset with no dimming, so the flow is not broken. Stacked sheets dim and push back each parent in turn.
- **Text over a material is heavier and higher in contrast** than on a solid surface. Colour sits on a solid layer, not on the translucent one.
- **Where floating chrome meets content, a soft fade replaces a hard divider**, and only where the two overlap.
- **A material arrives as a material**: blur and scale change together on enter and exit, not opacity alone.

Limits that hold: every text and background pair meets contrast over the busiest content that can scroll beneath it, in each colour scheme. The values are tokens. Animated blur stays inside the limit in `motion-mechanics`, and a backdrop blur is measured on a mid-range phone before it ships (`.agents/skills/performance/SKILL.md`). Under `prefers-reduced-transparency: reduce` the surface becomes solid, and under `prefers-contrast: more` it becomes near solid with a defined border.

### Sound and haptics

Rare on the web, and an intake question before any is added. If a product uses them: the cause is obvious, the sound or vibration lands on the same frame as the visual change, and it is kept for meaningful moments (success, error, commit, snap). Too much feedback teaches people to ignore all of it. Nothing plays sound unasked.

### Reduced motion, for large surfaces

`motion-mechanics`, "Reduced motion", is the rule. Also avoid full-viewport moving backgrounds, slow oscillations near one cycle in five seconds, and abrupt brightness jumps such as an unanimated switch between colour schemes. A large object that must travel fades out, moves and fades back.

### Orientation and control

- **Every screen answers** where am I, where can I go, what is there and how do I get out.
- **A control sits near what it affects**, arranged to mirror what it changes.
- **What looks the same behaves the same.** Break a known pattern only with evidence that the new one is better.
- **Undo for slips. A confirmation only for what is destructive and cannot be undone**, since overuse trains people to click through.
- **Ask for a permission at the moment of need**, and only for what is needed.
- **The common path first, advanced options one level down.** Hiding everything in one menu looks minimal and is not simple.
