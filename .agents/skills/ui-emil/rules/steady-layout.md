---
title: Keeping the layout steady
tags: layout-shift, loading, cls
---

## UI layout shift

A layout shift is content moving when nothing the user did explains it: data arrived, a font swapped, a banner appeared, an answer landed a second after the click. Movement the user asked for, as they ask, is the interface responding (`motion-mechanics`).

Adapted from the `fix-layout-shift` skill in Emil Kowalski's skills (see `.agents/skill-lock.json`), fitted to this stack. `.agents/skills/performance/SKILL.md` owns the Cumulative Layout Shift metric and its target. This file is how a screen is built so the metric has nothing to count, and how a shift is found when one is reported.

**The developer's machine hides it.** A warm cache, a fast connection, locally installed fonts and data that answers in 40 ms show a page that never moves. Judge every screen on a slow connection with the cache off.

### One rule

**The final size of everything is known before its content arrives.** Every rule below is a case of it. A fix that does not make the size known earlier is not a fix.

### Build it so nothing moves

- **Media has dimensions.** An image, video, embed or inline SVG has `width` and `height`, or its box has an `aspect-ratio`. Use the framework's image component, which requires them (`.agents/skills/nextjs/SKILL.md`). With its fill mode the parent has the size. An image whose size is unknown at render (an upload, CMS content) has its dimensions stored when it is saved.
- **Room for text goes below a box with an `aspect-ratio`, not inside it.** Text grows with the user's text size and the box does not, so a caption or price row reserved inside it is clipped. Reserve that row in `rem`, under the box.
- **A fixed-size slot is sized on its wrapper**, never on the loaded image, so the fallback (initials, an icon) takes the same box.
- **Fonts load through the framework's font system**, never a hosted stylesheet. No icon fonts.
- **The fallback face is measured, not assumed.** `next/font` fits its generated fallback to Arial by one average width, taken from Latin letters. A bold title can still wrap differently at the swap, other scripts are not fitted, and Android and many Linux systems have no Arial. Where text moves at the swap, declare your own fallback `@font-face` for each script and weight in use, naming with `local()` a font each target system has. Set `size-adjust` and the ascent, descent and line-gap overrides from the two fonts' measured metrics, list the faces in the loader's `fallback`, and turn `adjustFontFallback` off. Never guess an override: a guess moves the shift. Compare widths on the text that recurs (titles, labels, prices), not only on sentences, and on digits, since `ch` is the width of "0".
- **A skeleton is the real component in its loading state**, with the same padding, gaps, line count and number of rows. A text bar sits in a box of the line's full line height, not its font size. A loading state smaller than its content is a shift.
- **A refetch keeps the previous data on screen** with a quiet pending mark. Filtering, sorting and paging never collapse a list to a spinner and back.
- **A suspense or lazy-load fallback has the content's size**, never nothing. What is above the fold is not lazy-loaded.
- **A block that exists only when the data says so has its place decided first.** Reserve its space, render it on the server, or put it where it pushes nothing: the end of the page or an overlay.
- **Nothing is inserted above what the user is reading or about to press.** A cookie notice, an announcement or a "new version" bar is in the first server render, or is a fixed overlay. A toast, a chat widget and a consent manager are always fixed-position. New items above the reader wait behind a "3 new" control.
- **A control keeps its size across its states.** A button is as wide as its longest label ("Save", "Saving…", "Saved"), with the inactive labels stacked in the same grid cell and hidden with `visibility`. A spinner is laid over the hidden label. A state that turns text bold reserves the bold width. A border that appears on hover, focus or selection is there, transparent, in every state.
- **A validation message has its line reserved under the field**, or appears where it pushes nothing. An error must not move the submit button as the user reaches for it.
- **Numbers that change use tabular figures**, and a value that can grow a digit ("9" to "10") has a minimum width in `ch` or sits where growth pushes nothing.
- **A table that loads or sorts has fixed column widths.**
- **The scrollbar's room is always held**: `scrollbar-gutter: stable` on the root. Otherwise the page moves sideways when it becomes long enough to scroll, and again when a dialog locks scrolling. Never `100vw` for width.
- **Layout heights on a phone use the small viewport unit** (`svh`). `dvh` follows the browser toolbar and resizes the layout mid-scroll. It is for a full-screen overlay, or an app shell whose document does not scroll.
- **The server and the client render the same layout.** Anything that depends on the session, a stored preference, the theme, the viewport, the locale or the time zone is known on the server (a cookie, the request) or rendered at its final size. Layout that differs by width is CSS media queries, never a JavaScript media query. A component never returns nothing until it has mounted. A script that sets the theme before paint is inline, which is a Content-Security-Policy decision (`.agents/skills/security/SKILL.md`).
- **Animation moves no neighbour.** Animate `transform` and `opacity` (`motion-mechanics`, "Performance"). A sticky header keeps its in-flow height and scales its contents.
- **A late answer fills a space already there.** Hold its final size from the click, show the pending mark on the timing in `ui-emil`, "Bounce and pending feedback", then fill it. "The user clicked" does not cover content that arrives a second later.

### Fixes that only hide it

Each of these leaves the shift in place and makes the page slower or the jump longer:

- hiding the page, or a region, until everything has loaded;
- a `min-height` of the whole viewport on a wrapper;
- a fade or a slide on content that moves. A fade over a jump is a slower jump;
- delaying the render.

### Finding a shift

Use the running app and the browser tool the session has (`.agents/skills/agent-app-check/SKILL.md`).

1. **Slow, cold, two widths.** Throttle the network to a slow mobile profile (Slow 4G: about 560 ms of latency, 1.4 Mbps down and 0.7 Mbps up), turn the cache off, slow the CPU four times for the narrow width, and load each changed route at the narrowest supported width and a wide desktop one. A pass on a fast connection with a warm cache proves nothing. Check against a production build when the change touches fonts, caching or streaming, since the dev server loads them differently.
2. **Record what the browser reports.** The browser's layout-instability entries (a `PerformanceObserver` on `layout-shift`, started before the page's scripts, or the Layout Shifts track of a DevTools performance trace) give, for each shift: when it happened, its score, whether an input came just before it, and each element that moved with its rectangle before and after. Collect them per route and width.
3. **Step through the load.** Take screenshots at intervals, or record the load and step through it frame by frame. The report misses some movement. See "What the measurement misses".
4. **Then interact.** The shifts that cause a wrong click happen after load. On each changed screen:
   - submit a form with errors;
   - press every button whose label changes;
   - let every counter, timer, price and relative time update;
   - hover and select every link, tab and card;
   - open every dialog and menu, with scrollbars set to always show;
   - scroll to the end of a list that loads more, and wait;
   - stay past a toast, a banner and a consent notice.

   A shift flagged as following an input is judged by one question: did the user ask for this movement, now?

5. **Name the cause, not the element.** The report names what moved. The cause is usually the thing above or beside it that changed size. Look it up in `shift-causes`. Group shifts by cause: twelve moved rows on six pages are often one avatar with no dimensions.
6. **Fix it at the source**, in the shared component or the primitive, not on each page that uses it.
7. **Prove it the same way.** Reload under the same throttling at both widths and confirm the shift is gone and no new one appeared. A before and after pair (two traces, two recordings or two screenshot series) goes in the report.

#### What the measurement misses

The browser reports elements whose position changed between frames. It does not report:

- movement made with `transform`;
- shifts inside a cross-origin frame;
- an element that grows without moving anything else, such as text whose width changes in place;
- anything outside the viewport.

So a clean report is not a clean screen. Look at the frames.

### How bad it is

| Grade   | What happened                                                               | In review                                            |
| ------- | --------------------------------------------------------------------------- | ---------------------------------------------------- |
| Mis-tap | A control moved while it could be pressed, so the user can hit another one  | A finding                                            |
| Jump    | Visible content moved with nothing the user did to explain it               | A finding on a public route's load, else a follow-up |
| Jitter  | Small or repeated movement: a width changing as a number updates, one pixel | A follow-up                                          |

A finding names the route, the width, what moved, by how much and when, the cause, and the `file:line` of the fix. Whether a route's score meets the target is a `performance` claim and needs that skill's evidence: a number with its conditions.

### What cannot be fixed in the code

A third-party embed, an ad slot or a response of unpredictable length has no knowable size. Hold a minimum height for the usual case, never collapse an empty slot after load, and say in the report what would fix it properly.

### Holding a room for what varies

**A room for items that wrap holds unseen copies of them.** Lay copies that wrap the same way in the same grid cell as the items; a min size computed for one row breaks once the items wrap (the box viewer's turn buttons at 320 px and 200% text).

**Hold a room sized in rem outside a fixed-ratio box, never inside it.** A line room carved out of an aspect-ratio square takes more of the square as the reader's text size grows, so the content sharing the square shrinks (the box viewer's front at 320 px and 200% text). Put the room under the square, so the block grows instead.
