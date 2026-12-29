---
title: Component polish
tags: components, details, toasts, clip-path
---

## Component polish

The details expected on a finished component. None is visible alone. `motion-mechanics` already holds the press scale, origin-aware popovers, the tooltip rule, transitions over keyframes, the blur over a crossfade and percentage translation. They are not repeated. A detail is built once, in the primitive (`.agents/skills/ui-primitives/SKILL.md`).

### How a loved component is built

Principles from building a widely used toast library. They apply to any shared component.

- **Adopting it takes almost nothing.** Mount once, call from anywhere. Each hook, provider or required prop is a reason not to use it.
- **The defaults are the product.** It looks and moves right with no configuration. Options come second.
- **Edge cases are handled where nobody sees.** Timers pause while the tab is hidden. Gaps between stacked items are bridged so hover does not flicker. The pointer is captured during a drag.
- **Its motion fits its personality.** Timing, easing, the look and even the name agree with each other.
- **People can try it before adopting it.** A page of live examples with the code beside them.

### Details by component

| Component                    | Detail                                                                                                                                                                                                                                                                               |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Anything pressable           | The press state changes the surface as well as the scale, so the feedback is not movement alone                                                                                                                                                                                      |
| Button with changing content | The content swap is a short crossfade with a slight blur, under the press scale, so the label reads as one object changing                                                                                                                                                           |
| Tabs, segmented control      | For a moving active indicator whose text colour must change in step: render the list twice, style the copy as active, clip it to the active item and animate the clip. One element is revealed, so colour and background cannot fall out of step                                     |
| Destructive action           | Hold to confirm: a clipped overlay fills linearly while held and returns fast on release. It always has a keyboard and single-press path to the same result (`.agents/skills/accessibility/SKILL.md`)                                                                                |
| Before and after             | Two images overlaid, the top one clipped by the drag position. No extra elements                                                                                                                                                                                                     |
| Image on a marketing page    | A clipped reveal as it enters view, made with a CSS scroll-driven animation inside `@supports`, so the image is visible where that is unsupported and when script fails. Never on a product screen, and never on the page's largest element (`.agents/skills/ui-marketing/SKILL.md`) |
| Entering list items          | The opacity change has to work against the height change. There is no formula: adjust on a recording                                                                                                                                                                                 |
| Spinner                      | A faster spin makes the same wait feel shorter                                                                                                                                                                                                                                       |
| Pointer-tracking decoration  | Follows the pointer through a spring, never directly: a value tied straight to the pointer has no motion in it. Marketing only, fine pointers only, off under reduced motion                                                                                                         |
| Depth effects                | 3D rotation with preserved depth can orbit or flip without script. A rare set piece                                                                                                                                                                                                  |
| Gradient fade                | Ease the colour stops along a curve. A two-stop fade to transparent shows an edge                                                                                                                                                                                                    |
| Avatar, icon in a row        | Never shrinks (`stress-testing`)                                                                                                                                                                                                                                                     |
| Numbers that change          | Tabular figures. A count that animates rolls its digits. It does not re-render text                                                                                                                                                                                                  |
| Small touch target           | Enlarge the hit area with an invisible pseudo-element, to 44 px on touch, without growing the layout                                                                                                                                                                                 |
| Relative time                | An absolute date after about a week                                                                                                                                                                                                                                                  |
| Body text                    | A line near 65 characters                                                                                                                                                                                                                                                            |

### Clipping as an animation tool

A rectangular clip (`clip-path: inset(...)`) is the sanctioned exception to "animate transform and opacity" in `motion-mechanics`. It reveals without moving anything, so neighbours hold still, and it needs no extra elements. Its uses are in the table: hold to confirm, the tab indicator, the compare slider and the image reveal.

### Toasts

Whichever implementation the UI package has:

- **One mount, at the root**, outside any dialog or transformed ancestor. An ancestor with a transform, a filter or clipped overflow puts the toast behind an overlay or cuts it off.
- **Called from client code.** A server action returns its result, and the client code that receives it shows the toast.
- **A pending toast is updated in place** to its success or failure, by identity. Never a second toast stacked on the first.
- **It enters and leaves through one edge**, and swiping toward that edge dismisses it.
- **It follows the product's colour scheme**, and its timers pause while the tab is hidden.
- **A design-system toast is the library's behaviour with the project's own markup and tokens**, wrapped in one function the app calls. Overriding a library's default styles class by class is the sign to go headless.
- **No toast for what the user can already see** (`.agents/skills/ui-review/SKILL.md`).

### A library before a hand-built part

**A component with real edge cases is not written by hand.** A hand-built dropdown has no focus management, and a hand-built toast jumps when a second arrives. The same goes for a dialog, a number that animates by re-rendering its text, and a thousand rows rendered directly.

**The project's stack decides which library.** The UI package's primitives and its motion barrel come first (`ui-primitives`). A project that already uses another keeps it. A new one follows `.agents/skills/package-management/SKILL.md`.
