---
title: Causes of layout shift, by what arrives late
tags: layout-shift, loading, fonts, images, hydration
---

## Causes of layout shift, by what arrives late

The report names the element that moved. The cause is usually something above or beside it that changed size. Look up the cause. Every fix makes the final size known before the content arrives.

### Fonts

| You see                                                            | Cause                                                                             | Fix                                                                                                               |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| Every page moves a few pixels early in the load, and lines rebreak | The web font replaces a fallback with different metrics                           | Load it through the framework's font system, and measure its fallback (`steady-layout`)                           |
| Headings move and body text does not                               | The display face loads later than the body face                                   | Declare both through the font system, so the faces used above the fold are preloaded                              |
| A bold title rewraps at the swap, or only on Android or Linux      | The generated fallback fits Arial at one width, and that system may have no Arial | Measured fallback faces per script and weight (`steady-layout`)                                                   |
| Text appears late, then pushes content                             | The font blocks rendering, then lays out                                          | A matched fallback with swap. The optional display mode where no swap is acceptable, at the cost of a first visit |
| Bold or italic text jumps apart from regular text                  | Only one weight is loaded and the others are synthesised first                    | A variable font file, or every weight used above the fold declared                                                |
| Icons show as letters or boxes, then appear                        | An icon font                                                                      | Inline SVG icons with dimensions (`.agents/skills/ui-primitives/SKILL.md`)                                        |

### Images, video and embeds

| You see                                         | Cause                                                | Fix                                                                     |
| ----------------------------------------------- | ---------------------------------------------------- | ----------------------------------------------------------------------- |
| Content under an image jumps down when it loads | No width and height                                  | The image component with its intrinsic size                             |
| The same, for uploaded or CMS images            | Dimensions unknown at render                         | Store width and height at upload, and add them when rendering rich text |
| An avatar slot is empty, then full size         | The size is on the loaded image only                 | Size the wrapper. The fallback takes the same box                       |
| A fill-mode image collapses                     | Its parent has no size                               | An explicit size or an `aspect-ratio` on the parent                     |
| A video or frame grows from a small default box | The default size of a replaced element               | An `aspect-ratio` and full width on the element or its wrapper          |
| A social or map embed grows in steps            | Its script injects content of unknown height         | A wrapper with a minimum height for the usual result                    |
| An inline SVG shows large, then shrinks         | No width and height attributes until the CSS arrives | Width and height attributes on every inline SVG                         |
| A carousel changes height between slides        | Slides of different heights                          | The track takes the tallest slide's height, or an `aspect-ratio`        |

### Async data

| You see                                                      | Cause                                              | Fix                                                                           |
| ------------------------------------------------------------ | -------------------------------------------------- | ----------------------------------------------------------------------------- |
| A section appears between two others after load              | A block rendered only once the data says it exists | Reserve it, render it on the server, or place it where it pushes nothing      |
| A small spinner becomes a tall list                          | A loading state much smaller than the content      | A skeleton of the content's size                                              |
| Filtering or paging collapses the list to a spinner and back | The data is cleared while refetching               | Keep the previous data while the next loads, with a quiet pending mark        |
| Content pops in at a suspense boundary                       | A fallback with no size                            | A fallback of the content's size                                              |
| A lazily loaded component arrives and pushes content         | A lazy chunk with no placeholder                   | A loading fallback of its size, or no lazy loading above the fold             |
| Table columns reflow when rows arrive or the sort changes    | Automatic table layout                             | Fixed table layout with column widths, and tabular figures in numeric columns |
| A count in a heading appears and moves its neighbours        | The count renders only when loaded                 | Reserve its width, or put it where growth pushes nothing                      |

### Skeletons

| You see                                             | Cause                                            | Fix                                                                   |
| --------------------------------------------------- | ------------------------------------------------ | --------------------------------------------------------------------- |
| Rows grow a little when content replaces a skeleton | Bars sized to the font size, not the line height | Each bar sits in a box of the line's full line height                 |
| The list grows or shrinks when it loads             | A fixed number of skeleton rows                  | The row count from the page size, or from the last visit              |
| Gaps change on load                                 | The skeleton has its own padding and gaps        | Render the real component in a loading state, so the two cannot drift |
| Card heights change on load                         | The skeleton lacks a line the real card has      | Every line a typical item has                                         |

### Text and numbers

| You see                                             | Cause                                  | Fix                                                                                   |
| --------------------------------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------- |
| Text beside a timer, price or counter jitters       | Proportional digits                    | Tabular figures                                                                       |
| "9" becoming "10" pushes its neighbours             | The string grew                        | A minimum width in `ch` for the realistic maximum, or the value at the end of the row |
| A button resizes when its label changes             | Its width comes from the current label | Stack every label in one grid cell and hide the inactive ones with `visibility`       |
| A button resizes when a spinner replaces its label  | The spinner is narrower than the text  | Keep the label in place, hidden, with the spinner over it                             |
| Text moves when it turns bold on hover or selection | Bold text is wider                     | Reserve the bold width with a hidden bold copy of the label                           |
| A line reflows as a variable font's weight animates | Weight changes width                   | The same reservation, or animate a property that does not change width                |

### Interaction states

| You see                                            | Cause                                    | Fix                                                                     |
| -------------------------------------------------- | ---------------------------------------- | ----------------------------------------------------------------------- |
| A card or tab nudges a pixel on hover or selection | A border that exists only in that state  | A transparent border in every state, or an outline or shadow            |
| The submit button moves down when an error appears | The message is inserted into the flow    | Reserve a line under each field, or show errors where they push nothing |
| "Saved" or "Copied" appears and pushes the button  | An inline status inserted into the flow  | Reserve its space, or use a tooltip or toast                            |
| A toast pushes the page                            | The toast is in the document flow        | Toasts are fixed-position overlays                                      |
| Content moves a second after a click               | The result arrived late and was inserted | Hold the final size from the click, and fill it                         |

### Overlays and scrollbars

Test with scrollbars set to always show. Overlay scrollbars hide this whole class from the developer and not from the user.

| You see                                                   | Cause                                 | Fix                                                  |
| --------------------------------------------------------- | ------------------------------------- | ---------------------------------------------------- |
| The whole page moves sideways when data arrives           | The page became long enough to scroll | `scrollbar-gutter: stable` on the root               |
| The page moves when a dialog or menu opens                | The scroll lock removed the scrollbar | The same, and check fixed headers do not move either |
| A notice or announcement bar pushes the page from the top | A banner inserted in flow after load  | In the first server render, or a fixed overlay       |
| A "new version" bar pushes content mid-session            | The same, later                       | A fixed overlay or a toast                           |

### Viewport units on a phone

| You see                                               | Cause                                        | Fix                      |
| ----------------------------------------------------- | -------------------------------------------- | ------------------------ |
| Full-height sections resize while scrolling           | `dvh` follows the collapsing browser toolbar | `svh` for layout heights |
| The bottom of a full-height hero is under the toolbar | `vh` is the large viewport                   | `svh`                    |
| Content shifts sideways by a scrollbar's width        | `100vw` includes the scrollbar               | `width: 100%`            |

### Server rendering and hydration

| You see                                           | Cause                                                    | Fix                                                                                            |
| ------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| The header shows "Sign in", then an avatar        | The session is read only on the client                   | Read it on the server, or hold a placeholder of the signed-in size                             |
| A sidebar renders open, then collapses            | The state is in local storage                            | Store it in a cookie and read it on the server                                                 |
| The theme's icon, logo or layout swaps after load | The theme is resolved on the client                      | Set a theme attribute before paint and key the CSS off it (`.agents/skills/security/SKILL.md`) |
| The phone layout renders, then the desktop one    | A JavaScript media query with a server default           | CSS media queries for layout                                                                   |
| A component is absent, then appears               | It returns nothing until mounted                         | Render the server-safe version at the same size                                                |
| A date or number changes length after hydration   | Server and client format with different locales or zones | Pass the locale and zone explicitly (`.agents/skills/i18n/SKILL.md`)                           |
| Unstyled content flashes, then reflows            | The route's CSS arrives after its HTML                   | Styles that are part of the build's output for the route, as CSS Modules are                   |

### Scroll position

| You see                                               | Cause                                             | Fix                                                                            |
| ----------------------------------------------------- | ------------------------------------------------- | ------------------------------------------------------------------------------ |
| What you are reading moves when something loads above | Content inserted above the viewport               | Do not insert above the reader: show a "new items" control and insert on press |
| Loading older messages at the top jumps the view      | Content prepended without keeping the position    | Measure the scroll height before, and add the difference after                 |
| A link to an anchor lands in the wrong place          | Content above the target loaded after the scroll  | Reserve the space above, and `scroll-margin-top` for a sticky header           |
| Back navigation restores the wrong position           | The list was not loaded when the position was set | Restore after the data is ready, or serve the list from cache                  |

### Third-party content

| You see                                       | Cause                                            | Fix                                                               |
| --------------------------------------------- | ------------------------------------------------ | ----------------------------------------------------------------- |
| An ad slot collapses, expands or changes size | Its size is unknown until filled                 | A minimum height for the usual size. Never collapse it after load |
| A chat or consent widget pushes content       | The widget is injected into the flow             | A fixed-position overlay                                          |
| An embedded frame shifts inside               | Shifts inside a cross-origin frame go unreported | Reserve the frame's size from outside, and look at the frames     |

### Animation

| You see                                                   | Cause                         | Fix                                                                    |
| --------------------------------------------------------- | ----------------------------- | ---------------------------------------------------------------------- |
| Neighbours move while an element animates                 | A layout property is animated | `transform` and `opacity`. An accordion's neighbours are meant to move |
| A sticky header changes height and moves what is under it | The header resizes on scroll  | Keep its in-flow height and scale its contents                         |
