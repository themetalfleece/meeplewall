---
title: Choreographing several elements
tags: motion, stagger, sequence, choreography
---

## Choreographing several elements

Once two or more things move on the same event, the decisions are about the relationships between them: order, overlap and stillness. `motion-mechanics`, "Stagger and choreography", holds the limits (one entrance per container, the stagger range, no uniform stagger, exits together). This file is the method that gets a group inside them.

**Good choreography is mostly cutting moving parts and running the rest together.** Each piece can be smooth alone and the group still makes the user wait. A sequence that works reads as one gesture. One that does not reads as a queue.

### 1. Cast every element

List everything that moves on the event and give each a role, before any timing.

| Role       | What it is                                                                     | Treatment                                           |
| ---------- | ------------------------------------------------------------------------------ | --------------------------------------------------- |
| Lead       | The one thing the user must notice: the title, the new view, the item acted on | Moves first, travels furthest, is on screen longest |
| Support    | What follows the lead: a subtitle, the actions, the rest of a list             | Follows, with shorter and smaller motion            |
| Decoration | Pills, badges, background accents, dividers                                    | Fades in place, or nothing                          |
| Static     | Everything else, including a container whose content animates                  | Does not animate                                    |

Two elements that both want to be the lead are a hierarchy problem, and motion cannot solve it (`.agents/skills/ui-design/SKILL.md`, "Composition"). Most groups shrink at this step: a panel with eight menu items becomes one move, and the items are already there.

### 2. Pick a relationship for each pair

| Question                                                                     | Relationship                                                  |
| ---------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Do they belong to one visual object or one moment?                           | Together: same start, same timing family                      |
| Does their order carry no meaning?                                           | Together. Order without meaning is delay                      |
| Order matters, and showing both at once looks fine                           | Overlap: the second starts while the first still moves        |
| Order matters, and both at once would look broken                            | Sequence: the second starts as the first ends, or just before |
| The child's motion cannot be controlled directly, as in a shared layout move | Carry: animate the parent and let the children come along     |

**Together** is the default. Sub-animations of one component share a timing family. An inner animation may take a lighter curve than its container, such as a slower content fade so the swap is visible, and it stays in the same easing family.

**Overlap** is the stagger. Order follows importance, which usually matches reading order: check. A title and its first paragraph that read as one unit share a beat. Vary the treatment as well as the delay: the lead travels furthest, support less, decoration fades. Direction follows reading order, or runs outward from the point the user touched.

**Sequence** only where overlap looks wrong:

- two dense views in a container that changes both width and height, where both visible at once is chaos;
- one element that would visibly pass through another, where the front face appears as the items have almost landed;
- a drawing with a cause and an effect, such as a box drawn and then its check.

Let the handoff overlap slightly. Starting the second move just before the first ends is what makes one gesture of two.

### 3. Hook secondary motion to a moment of the lead

Each supporting animation attaches to the lead's start, its impact or its settle. It never gets a delay that only looks about right.

- **Attach to the cause.** In a hover-then-press interaction the background pulses on the press, with it, not on the hover before.
- **Accents land with the lead**: a short burst in the last fifth of the timeline, the most important one first and the others a few tens of milliseconds behind.
- **A repeated action skips the build-up.** Once the hover state is in place, a press plays at once. Keep the proportions and move the whole thing earlier.

### 4. Fit the timing to what changed

- **Scale duration by distance.** When a container resizes between views, a large jump takes the full fade and a small one with the same fade looks like a flicker. Derive it from the change in size, held between a minimum and a maximum inside the token band.
- **Scale bounce by size**, where the direction allows bounce at all.
- **With few states, tune each transition by hand.** A dozen chosen values beat a formula nobody can adjust. A formula is for too many states to tune.

### 5. Direction and exits

`motion-mechanics`, "Enter and exit", has the rules: direction matches navigation, an exit matches its entrance, exits go together and shorter. Content switching between sibling menus enters from the side the user came from.

### 6. Interruption

A sequence has more states than one animation. Try each:

- **Trigger it again mid-flight.** Leave a hover halfway, press Next twice, switch menus while the first opens. Each run stops what is in flight before starting. Sequences never stack.
- **Wait for the reset before chaining.** An idle loop that resumes after a hover starts only when every reset animation has finished.
- **Switch views fast.** Two children left mounted is the common fault. Each has a stable, unique key.

### 7. Idle hints

An animation that invites interaction waits a few seconds before its first run, repeats rarely, stops while the user interacts and resumes only after the reset. `motion-mechanics` limits how many play by themselves.

### Write the timeline first

Before code, one row per moving element in start order: the element, its role, when it starts, how long it takes, what moves, and its relationship to the one before. Then a second list: what was deliberately left still, and why.

Check the timeline against the limits in `motion-mechanics`. Then record the interaction and step through it frame by frame, since a wave and a queue look alike in the head and different on the recording. Last, imagine the fiftieth use of the day. If it would be skipped, cut it.

Say in the report what cannot be judged from code: whether the stagger reads as a wave, whether the crossfade reads as one object, and the moment to look at.

### Tools

Use the lightest that expresses the relationships (`motion-mechanics`, "Tool choice"):

- **CSS**, for a one-shot entrance: a delay per item with shrinking gaps, on an animation whose fill mode covers the delay, so a delayed item does not flash its final state first.
- **Declarative variants** of the motion engine, for a group that enters and leaves with state. Each role is a variant, and the stagger only sets when each starts.
- **Imperative sequencing**, only when several elements coordinate across several events and completion must be awaited. It is the hardest to maintain.
