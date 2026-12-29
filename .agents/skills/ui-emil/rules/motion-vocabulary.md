---
title: Names for motion effects
tags: motion, vocabulary, glossary
---

## Names for motion effects

A user describes what they see or feel ("springy", "it slides off", "it draws itself in"). Map it to the name, and use that name in the question back, the brand record and the code. One word per effect means a correction and its fix are about the same thing.

When two names compete, say how they differ and let the user pick. When nothing fits, describe the effect with these words and say it is an approximation.

### Appearing and leaving

| Name         | Means                                                            |
| ------------ | ---------------------------------------------------------------- |
| Fade         | Opacity only                                                     |
| Slide in     | Enters from off screen along one axis                            |
| Scale in     | Grows from slightly smaller to full size, usually with a fade    |
| Pop in       | Arrives with a slight overshoot. Scale in with bounce            |
| Reveal       | Uncovered gradually by a clip or a mask                          |
| Origin-aware | Grows out of the control that opened it, not from its own centre |

### Between states

| Name                      | Means                                                                |
| ------------------------- | -------------------------------------------------------------------- |
| Crossfade                 | One fades out as another fades in, in the same place                 |
| Morph                     | One shape becomes another                                            |
| Shared element transition | An element travels and transforms from one position to another       |
| Layout animation          | An element whose size or position changed moves to the new place     |
| Continuity transition     | A change that keeps the user oriented by connecting before and after |
| Direction-aware           | Content moves one way going forward and the other way going back     |
| Collapse                  | A section's height opens and closes                                  |

Crossfade or morph or shared element: same place, changing shape, or travelling.

### Timing several things

| Name          | Means                                                                  |
| ------------- | ---------------------------------------------------------------------- |
| Stagger       | Items animate one after another with a small delay between             |
| Orchestration | Several animations timed to read as one motion                         |
| Fill mode     | Whether an element holds its first or last frame outside the animation |
| Stepped       | An animation divided into discrete steps                               |

### Responding to the user

| Name             | Means                                               |
| ---------------- | --------------------------------------------------- |
| Press feedback   | A slight scale down while pressed                   |
| Hold to confirm  | A fill that grows while a control is held           |
| Swipe to dismiss | Dragging an element off screen to close it          |
| Drag to reorder  | Dragging items in a list while the others make room |
| Rubber-banding   | Resistance and return when dragged past a boundary  |
| Shake            | A quick side-to-side movement for a rejected input  |
| Ripple           | A circle growing from the point of a tap            |

### Easing and springs

| Name                | Means                                                                       |
| ------------------- | --------------------------------------------------------------------------- |
| Ease-out            | Starts fast and ends slow. The default for a response to the user           |
| Ease-in-out         | Slow, fast, slow. For something already on screen moving between two places |
| Asymmetric easing   | Speeds up and slows down at different rates                                 |
| Spring              | Motion from physics, with no set duration                                   |
| Stiffness           | How hard the spring pulls toward its target                                 |
| Damping             | How quickly it settles. Less damping, more bounce                           |
| Bounce              | A spring that overshoots and settles                                        |
| Perceptual duration | How long a spring takes to look finished while it still settles underneath  |
| Momentum            | Motion that keeps its velocity after a drag or an interruption              |
| Interruptible       | Can be redirected mid-flight without finishing first                        |

### Running by itself

| Name           | Means                                           |
| -------------- | ----------------------------------------------- |
| Marquee        | Content scrolling in a continuous loop          |
| Alternate      | A loop that plays forward, then back            |
| Pulse          | A repeating change in scale or opacity          |
| Float          | A slow, continuous drift up and down            |
| Idle animation | Subtle motion while an element waits to be used |

Each of these is a tell in `.agents/skills/ui-review/SKILL.md` when it sits on a persistent element with no reason.

### Scroll

| Name            | Means                                                            |
| --------------- | ---------------------------------------------------------------- |
| Scroll reveal   | Elements fade or slide in as they enter the viewport             |
| Scroll-driven   | Progress tied directly to the scroll position                    |
| Parallax        | Layers moving at different speeds while scrolling                |
| View transition | The browser connects two states or pages through shared elements |

### Effects

| Name          | Means                                    |
| ------------- | ---------------------------------------- |
| Clip          | Hard-edged hiding by a shape             |
| Mask          | The same with soft, fadeable edges       |
| Line drawing  | A path that draws itself                 |
| Text morph    | Text that changes character by character |
| Number ticker | Digits rolling to a value                |
| Shimmer       | A moving sheen on a loading placeholder  |
| Typewriter    | Text appearing one character at a time   |

### Principles with names

| Name                  | Means                                                             |
| --------------------- | ----------------------------------------------------------------- |
| Anticipation          | A small wind-up the other way before a move                       |
| Follow-through        | Parts keep moving and settle slightly after the main motion stops |
| Squash and stretch    | Deforming an element to show weight and speed                     |
| Perceived performance | The right motion makes an interface feel faster than it is        |
| Spatial consistency   | An element keeps its identity and place across states             |
