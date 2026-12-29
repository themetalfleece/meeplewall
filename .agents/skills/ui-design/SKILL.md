---
name: ui-design
description: >-
  How to make the visual and interaction decisions for a screen so it reads as
  designed for this product and not as a generated default. Read before
  designing a new page, screen, component or empty state, before choosing or
  changing colours, type, spacing, radius, shadow or motion, before writing
  interface copy, and when the user wants options, a restyle or a new look.
  Covers choosing a direction, the brand record, the design plan written
  before any code, page composition, how a direction is expressed through
  tokens, and the states each screen and async action needs.
upstream: anthropics/skills
---

# UI design

`.agents/skills/ui-primitives/SKILL.md` says how the interface is built: which primitive, where layout lives, how a CSS module is written. This skill says what to build. Read both.

Adapted from Anthropic's `frontend-design` (see `.agents/skill-lock.json`), reshaped for an app that already has a design system.

## Which job this is

**A screen inside an existing product.** The visual direction is already decided, and it lives in the tokens and the primitives. The work is hierarchy, density, states and copy. Consistency with the neighbouring screens outranks expression. Do not introduce a colour, typeface, radius or shadow the tokens do not have.

**A new direction.** A new product, a marketing or landing page whose look is not settled, or a restyle the user asked for. It starts with "Choosing a direction" below, then a design plan, and the plan becomes token values.

**How it looks finished and feels is `.agents/skills/ui-emil/SKILL.md`**, read beside this skill on every interface task. It says whether this checkout has Emil's paid skills. Its table names what to read for a new screen, one or two per step. The paid skills on layout, type, colour and surfaces go deeper than "Composition" and "Typography" here and win on taste. The brand chain, the tokens, the states and the async-action table below hold either way.

**A marketing or landing page** also follows `.agents/skills/ui-marketing/SKILL.md`.

When it is unclear which one a task is, that is an intake question (`.agents/skills/agent-intake/SKILL.md`).

**A direction is expressed through tokens, never through per-component overrides.** Colour, type, spacing, radius, shadow and motion timing are values of the `--ds-` custom properties in the UI package's `Theme/` (`.agents/skills/ui-primitives/SKILL.md`), and the design file is their source: change it first, then the token. A screen that needs a value the tokens lack either uses the nearest one or adds a token, as a decision the user sees.

## One brand, owned by the UI package

A product has one brand, and the UI package is the only place it lives. The chain runs one way:

1. **The brand record**: the chosen palette, type, shape, motion character and signatures, and the reasons, kept in the repository (a decision record or the design file). It is the source.
2. **Primitive tokens** hold its raw values: the palette, the type families, the scales.
3. **Semantic tokens** map roles to them: surface, accent, on-accent, muted, line, success, tag, radius, shadow, each font role.
4. **Primitives and layout components** in the UI package use only semantic tokens.
5. **Screens** compose primitives and layout components, and set no brand value of their own.

A rebrand edits steps 1 to 3 and nothing below them. A screen that needs a look the components cannot give gets a new variant or component in the UI package, not a local override. A colour, typeface, radius, shadow or width written in an app or feature is a finding, whatever it looks like.

## Composition

A page makes sense when a reader can say, in a glance, what it is, what matters most on it and what to do next. These principles get it there. They hold for every screen, plain ones included.

- **One frame for every page.** Every page sits in the same shell: the same header, footer, content width and side gutters, from one layout component. Content is centred within a readable maximum width. A page never sets its own outer width or margins.
- **Width follows the content.** Running text stays near 65 characters. A form sits in one narrow, centred column, its fields stacked, never stretched across a wide screen. A detail page with a main subject and an action uses two columns on wide screens, main content first and the action beside it, and stacks them in that order on narrow ones.
- **Hierarchy before decoration.** Decide what the eye lands on first, second and third, and make that order visible through size, weight, colour and position, not borders. Each view has one primary action, styled as primary. Everything else steps down.
- **Alignment.** Elements line up on shared edges. Within a page, every block starts at the same left edge (or the same start edge in a right-to-left locale), and labels, values and controls align in columns where they repeat. An element off the shared edges needs a reason.
- **Proximity and rhythm.** Space shows what belongs together: tight inside a group, wider between groups, widest between sections, each step taken from the spacing scale and used the same way on every page. Equal space everywhere hides the structure.
- **Few type steps.** A page uses three or four sizes from the type scale. Hierarchy within a size comes from weight and colour.
- **Colour means something.** The accent marks what to act on. The semantic colours mark state (success, warning, danger). The rest is neutral. A colour used for decoration in one place weakens it as a signal everywhere.
- **Balance and calm.** Leave room. A screen that feels crowded loses a group before it loses space. A page with little content is centred in the frame, not stranded at the top left of a wide screen.
- **Consistency over novelty.** The same thing looks and behaves the same on every page: the same button for the same kind of action, the same card for the same kind of object, the same place for the same control.

**Check each page against them, rendered.** For each changed page, write the first, second and third thing the eye should land on, then look at it at the narrowest and a wide width. Check that the order is right, every block is on the shared edges, groups read as groups, and nothing on it sets a brand value of its own.

## Choosing a direction

**In a product whose brand record already settles the look, skip this.** The tokens and the neighbouring screens decide.

- **Ask the user at intake whether they want to see options.** A user who has a brand, or can describe the look, goes straight to the plan. Otherwise the default is three working versions of one screen, built before any interface is, with what `ui-emil` names for comparing several versions.
- **Ask for an anchor**: a logo, a colour, a typeface, a site they admire or dislike.
- **The user picks**, by number, and may combine parts of several.
- **Record the pick in the brand record** in the same change: what was chosen and why, what was rejected with the user's reason, and the date. Then write the plan and the tokens. The prototype code is deleted and never ships.
- **Each later correction to the look becomes a rule in the brand record**, with the user's words. `ui-emil` names what to read for it. Only what the user expressed, and never a reason they did not give.

## Start from the subject

Distinctive choices come from what the product is, who uses it and what the screen is for. A tool a finance team works in all day and a sign-up page for a children's product should share almost nothing. Before designing, write one sentence each for the subject, the person using it and the one job of this screen. If the brief does not say, propose them and confirm at intake.

Design with the real content: real labels, realistic names and numbers, the longest value that will occur. Placeholder text hides the layout problems.

## Write the plan before the code

For a new direction, write a short plan and show it to the user before building. When the user picked from options, the plan is written for the pick:

- **Colour.** Four to six named values with their roles, mapped to the tokens they set.
- **Type.** The families and what each is for. One family or two, and if two, clearly different. A scale with deliberate weights and spacing.
- **Layout.** One sentence on the concept and a rough ASCII wireframe. Say how content aligns.
- **The one memorable thing.** Where this design spends its boldness. Everything else stays quiet.

Then check the plan for generated-looking defaults (`.agents/skills/ui-review/SKILL.md`). If a part of it is what you would produce for any similar brief, change that part and say what changed. Build only after that.

For a screen inside an existing product, the plan is shorter: what the eye lands on first, second and third, and every state from the list under "States".

## Defaults to avoid

`.agents/skills/ui-review/SKILL.md`, "Check for generated-looking defaults", says where the tells are listed. Each is fine when the brief or the brand record calls for it. Where the brief leaves a choice open, do not spend it on one of them.

Structure is information. A border, a divider, a number or a label belongs only where it tells the reader something about the content.

## Typography

Type carries most of the character of a screen. Choose families on purpose. Body lines stay near 65 characters and never pass 80. Give serif body text a little more line height than sans-serif. In a product screen, use tabular figures wherever numbers are compared in a column.

## Motion

Motion is decided with the layout and built in the same change. **A state change the user causes animates by default**, no animation makes the user wait, and what is seen many times a day stays near instant. Motion that plays by itself is one orchestrated moment per page at most. A direction's character is set through the motion tokens, never per component. `.agents/skills/ui-emil/SKILL.md` has the rest.

## States

A screen is not designed until each of these is: loading, empty, one item, many items, far too many items, the longest plausible text, an error, a partial failure, no permission, offline or slow, and the narrowest supported width. Which of them need product decisions is an intake question.

Nothing moves when a state replaces another, and each state holds up with worst-case content. `ui-emil` names what to read for both.

An empty state says what goes here and how to add the first one. An error says what happened and what to do next.

### One state table per async action

**For each submit, fetch or refetch a component makes, write down its states before building it**: pending, success, each error the server can return, and no data. For each state, say:

- what is shown, and what is announced (`.agents/skills/accessibility/SKILL.md`);
- where focus lands, and what happens if the focused control disappears;
- which controls are disabled. While a save is pending, that includes structural ones such as add, remove and Enter-to-add, and never the focused one (`ui-review`, "Forms");
- how each flag the action sets is reset: on success, on failure, when the follow-up refetch fails, when the page is restored from the back/forward cache (`pageshow`), and when the user edits the field.

A field edit clears only the messages that edit can fix. A form enforces every limit its schema enforces (count, length, range) before it sends, and a limit shown in copy comes from the schema's constant, never a literal. Sibling forms share one implementation of the pattern. Async states with no way out were the most common interface finding in review.

## Copy

Words are part of the design. Write from the user's side: name things by what they do for the user, not by how the system is built. A control says what happens when it is used, and keeps that name through the flow, so the button that says "Publish" leads to a message that says "Published". Errors do not apologise and are never vague.

`.agents/skills/writing-style/SKILL.md` has the sentence-level rules.

## Restraint and critique

Spend the boldness in one place. Before calling it done, remove one decorative thing.

Then look at it rendered, not at the code (`.agents/skills/agent-app-check/SKILL.md`), at a narrow and a wide viewport and in each colour scheme the product supports, and go through `.agents/skills/ui-review/SKILL.md`. That includes the generated-looking defaults, a slow load with nothing shifting, and the worst-case content.
