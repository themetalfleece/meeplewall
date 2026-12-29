---
title: Tells of generated interface work
tags: unslop, design, copy, review
---

## Tells of generated interface work

The free list, for a checkout without the paid Emil skills. With them, `emil-unslop-design` takes its place (`.agents/skills/ui-emil/SKILL.md`). Adapted from the gates of Hallmark (see `.agents/skill-lock.json`), December 2026. Tells age, and `.agents/skills/agent-skill-maintenance/SKILL.md` refreshes them.

### In the code and the diff

#### Colour and surface

- **A purple-to-blue, purple-to-pink or cyan-on-dark gradient**, on a surface or clipped to text. Search `linear-gradient`, `radial-gradient` and `background-clip: text`. Use one solid colour from the tokens, and weight for emphasis.
- **A glow or a wash as decoration**: blurred colour blobs behind text, a radial halo, a coloured shadow with no offset. Search `blur(`, `radial-gradient` and `box-shadow` values with a zero offset. Use a flat surface token, and show depth with the shadow tokens.
- **One container recipe on everything**: the same radius, the same soft grey shadow and the same border on every block, or a hairline border under a wide soft shadow on one surface. Pick the weakest thing that groups the content: spacing first, then a divider, then a section heading, and a card only for a self-contained object.
- **A framework's stock palette** as a value: its default indigo, violet or slate, or pure black and white literals. Search for hex, `rgb(` and `oklch(` outside the token files. Colours come from the project's tokens (`.agents/skills/ui-primitives/SKILL.md`).

#### Type

- **The eyebrow**: a short label in small type above a heading that only names what comes next, often in tracked capitals, often above every section. Delete it and read the page. If nothing was lost, it stays deleted. A line that carries a fact, a destination or an identifier is not an eyebrow.
- **Tracked capitals on small text**: labels, table heads, tags, chips and navigation set uppercase with wide letter spacing. Search `text-transform: uppercase` and `letter-spacing`. Use the body face one step smaller, in sentence case.
- **One word of a headline set apart**: in italic, in the accent colour, on a highlight band or underlined. Search for a `span`, `em` or `i` inside a heading. Set the whole heading one way, or break the line.
- **Monospace as costume**: a monospace face on labels, captions or metadata that are not code, a figure or a measurement. Use the body face.
- **Too many voices**: more than three font families, or more type sizes than the three or four `ui-design` allows a page.

#### Structure and layout

- **Content cut into identical cards.** Three equal columns of tiles with an icon above a heading, an icon inside a rounded coloured tile, a thick coloured stripe down a card's side. Records are rows in a table or a list. Vary width and weight where items differ in importance.
- **A card inside a card.** Search the markup for a container primitive nested in itself. Keep one layer and group the inside with spacing.
- **The template page**: a hero, three features, a call to action and a footer, in that order, or every part of the hero stacked on one centred axis. Build the page from what its visitor came to do. At most two centred elements, with one alignment broken.
- **Sequence markers on things that are not a sequence**: `01 / 02 / 03`, "Step 1" on parallel features, a count on tiles.
- **A hero made of a large number, a small label and a gradient.** A figure is a headline only when it is real, carries its unit and the page is about it.
- **Decoration text**: a scroll cue, a version or `BETA` pill in a hero, rotated text, a coloured status dot before a label with no state behind it. Keep a fact as a caption. Delete a decoration.
- **A drawn stand-in for the real thing**: browser chrome with traffic lights, a device frame, a product screen built from styled blocks with invented figures, an illustration where a photograph or the product belongs, an empty gradient box. Show a real screenshot or the real component, or nothing.
- **An emoji as an icon**, or two icon sets on one screen. Search the JSX for emoji characters. Use the project's icon set.
- **The stock close**: an email sign-up band above the footer on a page whose job is not subscribing. End on the action the page exists for.

#### Copy and content

`writing-style` owns the sentence-level rules. These are the tells specific to interface copy.

- **Template punctuation.** Metadata joined with middle dots, an arrow appended to every link or button label, a label written as `WORD - fragment`. Search the strings for `·`, `→` and `->`. Use separate elements with spacing, and a verb as the label.
- **Placeholder content left in.** Lorem ipsum, "Jane Doe", "John Smith", "Acme", `example.com` addresses and sample arrays named `mockData`, `sampleItems` or `dummy` in code that ships. Search for those words. Wire the real data, or render the empty state.
- **Marketing words in product copy**: seamless, effortless, powerful, robust, elevate, unlock, supercharge, next-generation, world-class. Say what the thing does, in the product's own nouns.
- **The rebuttal cadence and the filler opener**: "Not a tool. A platform.", "Built for modern teams". State the fact.
- **A stock second action** beside the primary: "Learn more" or "Get started" that leads nowhere different. One primary action, and a second only when it does something else.
- **The echo**: one fact repeated in several sections, or a section whose last line restates its heading.
- **A celebration for something the user can already see**: a success toast after a row visibly appears. Announce it to assistive technology (`.agents/skills/accessibility/SKILL.md`) and show nothing extra.

#### Motion

`.agents/skills/ui-emil/SKILL.md` owns the rules and the fixes. The tells to search for:

- a fade-and-rise entrance on every section;
- the same lift or scale on hover on every card, or a hover reaction on something that is not interactive;
- an image that scales or rotates on hover;
- bounce or overshoot easing on an ordinary state change;
- a looping pulse, glow or shimmer on an element that stays on screen;
- `transition: all`;
- content hidden at rest until a script reveals it, so the page is blank when the script fails.

### Only in the rendered page

The code cannot show these. Look at each changed screen at the narrowest and a wide width.

- **Sameness across sections.** Every section has the same composition, the same weight and the same gap. Squint, or blur the screenshot: the lead, then its support, then the groups should still read in that order. If everything reads at once, raise contrast with weight and colour, not with borders or smaller text.
- **No hierarchy.** Nothing lands first, several buttons are styled as primary, or everything is centred. Name the first, second and third thing the eye should reach (`ui-design`, "Composition") and check the page agrees.
- **Decoration without information.** Ask of every border, divider, icon, badge, number and label what it tells the reader. Remove the ones with no answer.
- **It could be any product.** Put a competitor's name on the page. If it still works unchanged, the content and the composition are generic. Use the product's own nouns, numbers and screens.
- **A page of frames.** Rows of empty picture boxes or blank avatars where material was promised. Set the facts in type, and keep a picture only where there is one.
- **Small things on a wide canvas.** A heading and one line adrift in a wide section, or a narrow column beside an empty half. Give the section something large enough to be its reason, or merge it into its neighbour. Never fill it with more words.
- **Everything moves, or everything reacts.** Each section enters the same way, and every block answers the pointer (`ui-emil`).
- **Foreign to its neighbours.** A screen inside an existing product that introduces a colour, radius, shadow or typeface the screens beside it do not use. This one is a finding whatever the brief says, unless the brand record changed.

### The named looks

These three whole looks appear in generated interfaces whatever the subject. For a new direction, do not choose one because the brief left the choice open:

- a warm cream background, a high-contrast serif display face and a terracotta accent;
- a near-black background with one acid-green, neon or vermilion accent;
- a newspaper layout: hairline rules, no radius, dense columns.

The same goes for a hue picked because of the category, such as blue for software or green for health, and for the first typeface a model reaches for as the display face. A version built for the user to choose from that lands on one of these is replaced, unless the user asked for it.
