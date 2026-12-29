---
name: ui-marketing
description: >-
  The rules that hold for any marketing or landing page: a company or product
  site, a pricing page, a launch page. Read before designing or building one.
  Covers where a marketing site lives in the stack, what every such page
  needs, that its facts are real, what is relaxed compared with a product
  screen and what still holds, and the SEO, performance and accessibility
  work a public page owes. It sets no look: the look comes from the brand
  record.
---

# UI marketing

A marketing page is a public page whose visitor has never seen the product and whose job is one action. This skill holds what is true of every such page: where it lives, what it must contain, what it may do that a product screen may not, and what a public page owes. It is about correctness, so it applies to every project that has one.

**It sets no look.** Palette, type, hero, imagery, voice and motion character come from the project's brand record. When the look is not settled, `.agents/skills/ui-design/SKILL.md`, "Choosing a direction", comes first. `.agents/skills/ui-emil/SKILL.md` covers how the page feels. Where one of Emil's skills disagrees with this one about a public page, this one wins.

## When it applies

- **A public page that sells or explains to a first-time visitor.** Everything here applies, on top of `.agents/skills/ui-design/SKILL.md`.
- **A product screen behind sign-in.** This skill does not apply. `ui-design` decides, and consistency with the neighbouring screens outranks expression.
- **Docs, a changelog, a blog.** They are reading pages. They take the marketing site's frame and tokens, the "Mandatory on a public page" section below, and `ui-design` for the rest.

A project with no marketing site leaves this skill out of its root `AGENTS.md` index and names it under `unusedSkills` (`.agents/README.md`, "How a project picks its skills").

## Where a marketing site lives

- **Its own app, or a route group with its own layout.** In a workspace it is a second app beside the product app. In a single app it is a route group such as `app/(marketing)/`, with its own root layout. Choose the separate app when the product's shell loads providers or SDKs a visitor does not need: a route group shares the root layout's client bundle. Which one is a kickoff decision (`.agents/skills/agent-project-setup/SKILL.md`).
- **One brand, the UI package's tokens.** The marketing site and the product draw from the same `--ds-` tokens (`ui-design`, "One brand, owned by the UI package"). What a marketing page needs and a product screen does not, such as a display type role, section spacing or an entrance duration, is added as tokens and variants in the UI package, never as literals in the marketing app.
- **Section components follow the layers** (`.agents/skills/component-structure/SKILL.md`). The page frame (header, footer, content width, gutters), the section box and the grids are layout components in the UI package. A section with content of its own (the hero, the pricing table, the FAQ) is a feature component of the marketing feature, composed from them. Nothing in the app sets a colour, a typeface, a width or a margin.
- **Every marketing route is static.** It renders at build time or from the cache, and the change that makes one dynamic is a decision (`.agents/skills/performance/SKILL.md`). The layout reads no cookie, header or session. "Go to the app" for a signed-in visitor is a plain link or a small client island, never a session read that turns the whole site dynamic.
- **Server components by default.** Client code is limited to islands: the menu toggle, a form, a piece of motion that needs script.

## What every marketing page has

The brand record decides how each of these looks and how many sections surround them. None is left out.

- **The first screen says what this is and who it is for**, and holds the primary action. A visitor who reads nothing else knows what the page offers.
- **One primary action**, named for what the visitor gets and worded the same wherever it appears. It is the only control styled as primary in any view (`ui-design`, "Composition").
- **A body built from what the visitor came to do**: the questions a stranger asks before acting, in the order they ask them. A section exists because the page has true material for it, not because a template has a slot (`.agents/skills/ui-review/SKILL.md`).
- **Proof, when the user supplied some.** With none, the page has no proof section.
- **A close** that offers the primary action once more.

## Facts are real

A marketing page makes claims to the public, so every fact on it is one the user supplied. No other skill relaxes this.

- **Nothing is invented**: no price, opening hour, metric, customer, logo, testimonial, rating, person or address. `ui-review` marks an invented fact as never allowed. A fact the page needs and the brief lacks is an intake question (`.agents/skills/agent-intake/SKILL.md`), and a section with no true material is left out and listed in the report.
- **A third party's logo or name appears only with the right to show it**, as its real mark and never a drawn look-alike.
- **Stand-in imagery is for prototypes.** A version built for the user to choose from may use stand-in photographs and assumed facts, because it never ships. On a page that ships, a stand-in photograph appears only by the user's decision, recorded with its source, its licence and the picture that will replace it. It is never presented as the client's own product, people or premises.
- **Each fact has one value.** A price, an hour or an address reads the same everywhere it appears and in structured data, from one source.
- **A control does what it says.** A form shows success only after a real send (`ui-review`).
- **Nothing is copied from a reference site**: not its code, its copy, its pictures or its signature effect.

## What is relaxed, and what still holds

A visitor sees a marketing page once or twice, which is the "rarely seen" row of the frequency table in `.agents/skills/ui-emil/SKILL.md`, so some product-screen rules loosen. Each relaxation is an allowance the design may use. None is required, and a page that uses none is a finished page.

| Topic                       | The general rule                                                                            | Allowed on a marketing page                                                                                                                    | Still holds                                                                                                                                                                                         |
| --------------------------- | ------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Motion that plays by itself | `ui-design`: one orchestrated moment per page at most                                       | An expressive hero entrance on load, and at most two set pieces, each in a section of its own                                                  | Nothing the visitor waits through: every word is readable and every control usable the moment it is visible. Each set piece has a finished state without script and under reduced motion            |
| The hero entrance           | `ui-emil`: enter from `opacity: 0` near `scale(0.95)`                                       | It may be staged in steps and run to about a second                                                                                            | The words are in the server-rendered HTML and never hidden waiting for script. The largest element of the first screen never starts invisible: it moves by `transform` only. It runs in CSS         |
| Durations                   | `ui-emil`: interface motion stays under 300 ms                                              | An entrance or a set piece that plays once may run longer, and a scroll-driven one follows the scrollbar                                       | Durations and curves are tokens. Press and hover feedback stay in their `ui-emil` bands. An exit is shorter than its entrance                                                                       |
| Scroll-driven motion        | `ui-review`: a scroll reveal on each section is a tell                                      | A set piece may follow the scroll inside its own section, pinned with `position: sticky`                                                       | Native scrolling: no scroll-jacking, no smooth-scroll library, no script that holds or steers the page. A reveal on every section stays a tell. Nothing is hidden at rest until a script reveals it |
| Hover movement              | `ui-emil`: hover changes colour or opacity, and lift or scale is for a rare primary element | When the brand record asks for it, a card that is a link may lift slightly and a photograph that is a link may scale slightly inside its frame | Only on interactive elements, only under `(hover: hover) and (pointer: fine)`, nothing resizes or pushes a neighbour, and keyboard focus shows the same state                                       |
| Section height              | `ui-design`: width follows the content, and no rule there sets a height                     | The design may pace sections to the viewport                                                                                                   | A section's height is a minimum, never fixed. Content that grows at 200% zoom, in a longer translation or on a small screen pushes it taller (`.agents/skills/accessibility/SKILL.md`)              |
| Type scale                  | `ui-design`: three or four sizes a page                                                     | Display sizes for the hero and section headings may sit above the product's scale                                                              | Every size is a type-role token in the UI package, and one kind of element has one size across the page                                                                                             |
| Marketing words             | `ui-review`: marketing words in product copy are a tell                                     | Persuasion is the genre. The test is whether each claim stands on a fact the user supplied                                                     | Filler stays out (`.agents/skills/writing-style/SKILL.md`), and so does every invented fact                                                                                                         |
| A skill's literal values    | `.agents/skills/ui-primitives/SKILL.md`: never a hardcoded style value                      | A skill's examples give pixel sizes, hex colours and millisecond values. They are starting values for tokens                                   | A component in the marketing app writes no literal colour, size, duration or curve                                                                                                                  |

Two more limits hold for a set piece:

- **Reduced motion removes or replaces the movement and loses no content.** Build the still form of a set piece first: it is the section.
- **A set piece is built to the performance rules in `ui-emil`**: CSS first, `motion` only through the UI package's barrel, no second animation engine, no React state per frame. One that needs a canvas or a large script shows a still first, mounts lazily as an island, counts against the budget and is judged on a mid-range phone.

## Mandatory on a public page

A marketing page is public, indexable and usually the slowest first load the project has. These three skills are not optional on it, and the page is not done until each one's check passes.

- **`.agents/skills/seo/SKILL.md`.** A unique title and description per page, one canonical URL built from the configured origin, Open Graph and Twitter metadata with an image, one `<h1>`, structured data where a type fits, the route in the sitemap. The main content and the metadata are in the first server response, readable with JavaScript off. Words are live text, never baked into a picture.
- **`.agents/skills/performance/SKILL.md`.** The largest element of the first screen is identified, server-rendered, not lazy, fetched at high priority and sized. An element at `opacity: 0` is not counted as painted until it shows, so an entrance that fades it in pushes Largest Contentful Paint back: measure the route with the entrance on. Fonts load through the framework's font system, never from a hosted stylesheet. Nothing shifts as fonts, images or a set piece load. First-load JavaScript and image weight are compared with the budget, and every figure reported is measured.
- **`.agents/skills/accessibility/SKILL.md`.** Reduced motion removes or replaces movement. Anything that moves for more than five seconds has a pause control. The page reflows at 200% zoom and at 320 pixels with nothing clipped by a section's height. Every control has a name, focus is visible and never under a fixed header, content that opens on hover also opens by keyboard and tap, and contrast holds on every ground the page uses.

`.agents/skills/privacy/SKILL.md` applies as soon as the page has a form, an analytics script or a third-party embed, and `.agents/skills/i18n/SKILL.md` when the site has more than one locale.

## The order of work

1. **Read the brief and write down** what is offered, who it is for, the one primary action, and the real material that exists: logo, pictures, screens, prices, proof, contact details. What is missing is an intake question.
2. **Find the look.** Read the brand record. With none, settle the direction first (`ui-design`, "Choosing a direction").
3. **Lay the page out with its real copy** (`ui-design`, "Start from the subject"). Copy is the user's: draft it, show it, take corrections.
4. **Write the token plan** (`ui-design`, "Write the plan before the code"), add the tokens and variants the page needs to the UI package, then build with the primitives.
5. **Check it.**

## Check it

1. **The generated-looking defaults** (`ui-review`), in the code and rendered.
2. **Rendered** (`.agents/skills/agent-app-check/SKILL.md`), at the narrowest supported width, a tablet held upright and a wide desktop:
   - the first screen says what this is and who it is for, and shows the primary action;
   - nothing scrolls sideways, and every picture has loaded at its reserved size;
   - each control answers hover, press and focus;
   - with reduced motion emulated nothing moves and nothing is missing;
   - with JavaScript off every word and picture is there.
3. **Every fact on the page traced to what the user supplied.**
4. **The three mandatory skills**, each by its own checklist, with the numbers recorded.
5. **The rest of `.agents/skills/ui-review/SKILL.md`**, as for any interface change.

## Related

- Planning a screen and its tokens: `.agents/skills/ui-design/SKILL.md`
- How it moves and feels: `.agents/skills/ui-emil/SKILL.md`
- The audit, and generated-looking work: `.agents/skills/ui-review/SKILL.md`
- How the interface is built: `.agents/skills/ui-primitives/SKILL.md`
