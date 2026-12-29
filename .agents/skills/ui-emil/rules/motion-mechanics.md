---
title: Motion mechanics
tags: motion, easing, duration, transitions, reduced-motion
---

## UI motion

Motion is built with the component, in the same change, with its reduced-motion and hover handling.

Adapted from Emil Kowalski's skills (see `.agents/skill-lock.json`) and generalized to this stack: CSS Modules, `--ds-` tokens, Base UI parts, and `motion` through the UI package's `Motion` barrel. The tempo and character tokens follow an idea from Meta's Astryx design system.

### The default is motion

**Every state change a user causes animates, unless the second list below says it stays instant.** A change with no transition reads as broken, because the user cannot see what changed or where it went. Each animation has a purpose you can name: feedback that the press was heard, where something came from or went, a state change made readable, or a bridge over content that would otherwise jump. Motion with no such purpose belongs only in a rare moment, such as first run or a success state.

These animate:

- Open and close: dialogs, drawers, popovers, menus, tooltips.
- Expand and collapse.
- List items and toasts entering and leaving.
- Selection and toggle: a switch, a checkbox, a tab's indicator.
- The press of anything pressable.
- Hover on a fine pointer, as a colour or opacity change.
- Reorder and layout change: siblings move to their new place while the changed item fades.
- Content swapped inside one container.
- A route or view change, where direction helps orientation.

These stay instant:

- Keyboard-initiated actions: a shortcut, the command palette, arrow-key navigation, a focus move.
- High-frequency hovers, such as table and list rows the cursor sweeps across.
- Anything seen dozens of times a session: core navigation, the content of a tab panel.
- Typing.
- Data being read. A chart, table or number does not re-animate on mount or refresh. A value animates only when a user action changes it.

**Frequency decides the cases the lists miss.** Ask how often one user sees it:

| Seen                                        | Motion                                                   |
| ------------------------------------------- | -------------------------------------------------------- |
| 100 or more times a day                     | None. Any duration reads as delay.                       |
| Tens of times a day (hover, common toggles) | Barely noticeable: colour or opacity, 150 ms or less     |
| Occasionally (dialog, drawer, toast)        | The standard values below                                |
| Rarely (onboarding, empty state, success)   | Room for a longer beat, a little bounce, a wider stagger |

**Never make the user wait for an animation.** Everything is clickable the moment it is visible, and no input is held until motion ends.

### Durations by interaction

The band for each interaction is in `ui-emil`, "Motion tokens".

**The project's `--ds-duration-*` tokens are the source.** A component never writes a literal duration. A project with no motion tokens adds one per band (`--ds-duration-press`, `-fast`, `-medium`, `-slow`), each inside its range, plus `--ds-duration-exit`.

**An exit is faster than its entrance**: enter at 200 ms, leave at 150 ms. The user has already decided to leave. Which parts use the exit token is in `ui-emil`, "Motion tokens".

**UI motion stays under 300 ms.** Dialogs, drawers, sheets and toasts are the exceptions. A 180 ms dropdown feels more responsive than a 400 ms one at the same real speed. A full-width sheet attached to a screen edge takes 500 ms on the drawer curve, and a small floating one about 200 ms.

**Slow where the user decides, fast where the system responds.** A hold-to-confirm fill runs 2 s linear while held and returns in 200 ms on release.

**The parts of one component share one duration and easing family**, so it reads as one object. A drawer that opens at one speed and resizes at another reads as two.

### Easing

The curve for each kind of motion is in `ui-emil`, "Motion tokens".

**Never ease-in on UI.** It starts slow, which delays the moment the user is watching. Ease-out at 200 ms feels faster than ease-in at 200 ms.

**Deliberate motion uses the token curves, not the built-in keywords**, which are too weak to read as intended. A curve the tokens lack is added as a token, taken from a published set such as easing.dev, never tuned by hand in a component.

### Enter and exit

- **Start near `scale(0.95)` with `opacity: 0`, never from `scale(0)`.** Anything from 0.9 to 0.97 works. Nothing real appears from nothing.
- **Contextual UI grows from its trigger.** A popover, menu, select or tooltip sets `transform-origin: var(--transform-origin)`, which Base UI supplies. A dialog is anchored to nothing, so it stays centred. Global UI such as toasts has one fixed position.
- **It leaves the way it came.** A toast that rose from the bottom edge leaves through it, which is also what makes its swipe direction obvious.
- **Direction matches navigation.** Going deeper brings the new view in from the inline end, and going back sends it out the same way. With `AnimatePresence`, pass the direction through `custom` on it and on the child, or the leaving view uses the old one.
- **A tooltip, hover card or dropdown may close with no animation.** An exit animates when it shows where the thing went. After one tooltip has opened, its neighbours open with no delay and no animation.
- **Anything that can be triggered again mid-flight uses a CSS transition, not keyframes.** A transition retargets from its current value. Keyframes restart from zero, so a second toast or a fast toggle makes the first jump.
- **Enter in CSS.** Base UI parts animate off `data-starting-style` and `data-ending-style`. Our own elements use `@starting-style` where the project's browser targets support it, in place of a mount flag set in an effect.
- **Exit of an unmounting element that is not a Base UI part uses `AnimatePresence`** from the `Motion` barrel. `mode="popLayout"` takes the leaving element out of the layout, so siblings close the gap while it fades. `mode="wait"` holds the new view until the old one has left, so it is only for two dense views that would collide. Each child has a stable, unique `key`.
- **Translate by percentage** when the element's size is unknown: `translateY(100%)` moves it by its own height.

### Interruptible at any moment

People close a menu while it is still opening. Every animation turns around from where it is.

- **It starts from the value on screen**, never from where the last animation would have ended.
- **State changes on the click, not when the animation ends.** The animation shows the state and never decides it.
- **Never guard with an `isAnimating` flag, a disabled trigger or a queue.** That hides the jump by making the user wait.
- **A closing overlay takes `pointer-events: none` at once**, so a click on the page behind it lands.
- **Cancel a pending timeout or `animationend` handler on every change**, and check the current state before unmounting. An old one removes an element that has reopened, or leaves one that closed.
- **Keep the element mounted and change its state.** A changing `key`, or `initial` values applied again, restart it from zero.

### Press and hover feedback

**Everything pressable scales to 0.97 on `:active`** (0.95 to 0.98), with `transition: transform` on the press duration and the ease-out token. The scale takes the label and icon with it, which is what reads as a press. The pressable area must not shrink with it: a pointer at the edge would be off the button when it lets go, which is no click. While pressed, an `::after` past the edge holds that room (`Button`).

**Hover changes colour or opacity, on the fast duration.** Scale, lift and shadow growth on hover are for a rare primary element, never a row or a card in a grid.

**Hover styles sit under `@media (hover: hover)`, and hover movement under `@media (hover: hover) and (pointer: fine)`.** A touch screen fires hover on tap and leaves it stuck.

### Stagger and choreography

- **One entrance per container.** When the panel slides in, its content is already there. Animating the parent and then staggering its children makes the user wait twice.
- **Run things together unless order means something**: reading order, cause and effect. Order without meaning is delay.
- **Stagger 30 to 80 ms between items and finish the group within about 300 ms.** In a long list, stagger the first few and bring the rest in with the last. A marketing hero seen once per visit may use 100 to 150 ms steps.
- **Never a uniform stagger.** Shrink the gaps as the group goes on, move the most important element furthest, and let decoration fade in place.
- **No stagger on anything opened many times a day**: menu items, rows, tab content.
- **Exits go together**, shorter and simpler. Nothing staggers out.
- **Motion that plays by itself is rare.** An idle hint waits a few seconds, repeats seldom and stops during interaction. `ui-design` allows one orchestrated moment per page. `.agents/skills/ui-marketing/SKILL.md` says what a marketing page may add.

### Springs and gestures

**Use a spring where motion must carry velocity**: a drag with momentum, a gesture the user can reverse mid-flight, an element meant to feel alive. A spring keeps its velocity when retargeted. The starting values, and when it may bounce, are in `ui-emil`, "Bounce and pending feedback".

**Use the Base UI part before writing a drag by hand** (`ui-primitives`): a drawer's swipe, snap points and focus trap are weeks of edge cases. A hand-built gesture follows `hand-built-gestures`: tracking the pointer, release, velocity dismissal, rubber-banding, pointer capture and linked values.

Drag and layout animation need `motion` features outside the default bundle. `ui-primitives` says how to widen it.

### Layout, loading and continuity

Movement the user asked for, as they ask, is motion. Movement nothing they did explains is a layout shift, and a fade over it is a slower jump. Fix the cause (`steady-layout` for finding it, `.agents/skills/performance/SKILL.md` for the budget):

- **Reserve the space before the content arrives.** A skeleton has the size of what replaces it, and shows only after the delay in `ui-emil`, "Bounce and pending feedback". A banner, an error message and an image have their room held.
- **A control keeps its size across states.** A label going from "Save" to "Saving" does not resize the button, and hover adds no weight or border width.
- **Numbers that change use tabular figures**, so the digits beside them hold still.
- **Content swapped in place crossfades.** When the two states still read as two objects, add `filter: blur(2px)` during the swap.
- **An element that leaves stops taking space at once**, so its siblings move while it fades.
- **Expand and collapse animate the measured height** the headless part supplies, with opacity, at about 200 ms. It is the one layout property animated, so it stays short.

### Performance

**Animate `transform` and `opacity`.** They skip layout and paint. `clip-path` and a measured accordion height are the stated exceptions. A colour or ring change on hover repaints without layout, which a short transition can afford.

| Do not animate                            | Animate                                                               |
| ----------------------------------------- | --------------------------------------------------------------------- |
| `width`, `height`, `padding` to resize    | `scale()`                                                             |
| `top`, `left`, `margin` to move           | `translate()`                                                         |
| `display` or `visibility` to show         | `opacity`, then `visibility: hidden` at the end so it takes no clicks |
| `box-shadow` on a moving or large element | `filter: drop-shadow()`, measured outside Chrome                      |

- **The frame budget is 16.7 ms at 60 Hz and about 8 ms at 120 Hz**, which most phones now run. Design for the smaller.
- **Transitions name each property, never `all`**, which animates whatever changes next, layout properties included.
- **No React state per frame.** A `setState` in a pointer, scroll or animation-frame handler re-renders every frame. Write `ref.current.style.transform` or set a motion value.
- **Never drive a child's transform from a custom property on a parent.** Custom properties inherit, so each frame recalculates every descendant.
- **Motion that plays while the page is busy** (a route change, a fetch, hydration) runs in CSS or the Web Animations API, off the main thread.
- **These `motion` features run on the main thread**: layout animation (`layout`, `layoutId`), `onUpdate`, `transformTemplate`, inertia, and any value driven each frame by a motion value (drag, `useTransform`). Before `motion` 14.2 the `x`, `y`, `scale` and `rotate` shorthands did too. On an older version, animate the full `transform` string.
- **Animated blur stays under 20 px.** It is costly, in Safari most of all, and 2 to 5 px softens a crossfade.
- **`will-change: transform` only after you see a one-pixel shift or measure dropped frames**, on the element that animates. Each promoted layer costs memory.
- **Judge it on a real mid-range phone.** A development laptop hides nearly all of this, and CPU throttling does not model a weak GPU.

### Reduced motion

**Under `prefers-reduced-motion: reduce`, movement is removed or replaced, never only shortened** (`.agents/skills/accessibility/SKILL.md`). That means fewer and gentler animations, not none: opacity and colour changes that aid understanding stay, at 200 ms or less. Translate, scale, stagger delays, bounce and momentum go, and a group appears together. A direct drag stays, because the user produces that movement. A sequence that is itself the explanation jumps between its frames.

It ships with the animation: a media query in the CSS module, and for `motion` the reduced-motion hook re-exported from the barrel.

### Tool choice, cheapest first

Stop at the first that fits:

1. **CSS transition**: hover, press, colour, any state held in a class or attribute, and every Base UI part.
2. **`@starting-style`**: entry on mount with no state.
3. **CSS animation**: fixed motion that must stay smooth while the page is busy.
4. **Web Animations API** (`element.animate()`): programmatic control with no library.
5. **`motion`**: springs, layout animation, exit of an unmounting element, gesture-driven values.

`motion` comes only from the UI package's `Motion` barrel, and a new animation adds no new engine (`ui-primitives`, "Animation"). A hook or component the barrel lacks is added to the barrel.

### Check it

In the code:

- Each state change the component has either animates or is on the instant list.
- Durations and curves are tokens, inside the band for the interaction, with the exit shorter.
- No `transition: all`, no ease-in, no `scale(0)`, no layout property animated outside a measured height.
- Contextual UI sets its `transform-origin`. Hover is gated. Pressables have an `:active` state.
- Anything retriggerable uses a transition or a spring.
- Reduced motion removes the movement. No state update per frame. `motion` comes from the barrel.

Rendered (`.agents/skills/agent-app-check/SKILL.md`), since feel cannot be read from code:

- **Slowed 2 to 5 times** in the DevTools Animations panel: the origin is right, coordinated properties stay in step, and a crossfade reads as one object.
- **Interrupted at about 30% and 70%**, slowed and at full speed. Close it while it opens and open it while it closes. Toggle it five times in a second: it ends in the state of the last click. Pick a third tab before the second settles. Press Escape halfway: focus returns to the trigger. Click the page behind it while it closes. Grab a drawer while it moves. Nothing jumps, stacks or stays mounted.
- **With reduced motion emulated**, interruptions included: nothing moves and nothing is lost.
- **On a slow connection with the cache off**: nothing shifts as content arrives.
- **Gestures on a real phone**, when a person can run one. Name it as not run otherwise.
