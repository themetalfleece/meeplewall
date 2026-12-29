---
name: ui-emil
description: >-
  How an interface looks finished and feels in use: motion, transitions, press
  and hover, gestures, component polish, phone feel, content that jumps as it
  loads, and screens tried against worst-case data. Read before building or
  changing any component, screen, animation, loading state or fixture, before
  using any `emil-*` skill, and when something feels abrupt, slow, janky or
  unfinished. Says which of Emil Kowalski's skills covers each job, uses his
  paid set when this checkout has it and the free rules here when it does not,
  and holds the stack rules that win over both.
upstream: emilkowalski/skills
---

# UI, Emil Kowalski's way

This tree has one source of interface taste: Emil Kowalski's skills. `.agents/skills/ui-design/SKILL.md` says what a screen is and `.agents/skills/ui-primitives/SKILL.md` how it is built. This skill covers how it feels and whether it is finished.

His skills come in two sets. The paid set (aiforui.dev) is wider and newer, and it is licensed to the person who bought it, so it is never committed. The free rules in this skill are adapted from his public repository (see `.agents/skill-lock.json`) and are always here.

## Which set this checkout uses

**Look for `.agents/skills/emil-ask-emil/SKILL.md`.** `node .agents/scripts/emil-skills.mts --status` gives the same answer.

- **It exists: use the paid skills, and do not open the rule files here.** Each paid skill replaces the free rules in its row below. Reading both gives two versions of one rule.
- **It does not exist: use the free rules.** They are complete enough to build with. Do not stop a task to ask for the paid set. `.agents/skills/agent-project-setup/SKILL.md` asks once.

The sections "Rules that win over both sets" and "Motion tokens" apply either way.

**The paid files stay on this machine.** Never commit them, copy their text into a tracked file, a commit message, a pull request or a report, or force-add them past the ignore rule. `pnpm validate` fails when git tracks one. Name the skill and state the finding in your own words.

## Which one to read

Read one or two per step, not the whole set. The first two rows cover a whole screen. Every other row applies only when the work has that job.

| The job                                               | Paid skill                                                                               | Free rule                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------- | ----------------------------------------------- |
| A new screen, while building it                       | `emil-design-foundations`, `emil-animate`                                                | steady-layout, motion-mechanics                 |
| A new screen, at the check                            | `emil-ui-review`, `emil-break-ui`                                                        | stress-testing, worst-case-values               |
| Any animation, transition, press or hover feedback    | `emil-animate`                                                                           | motion-mechanics                                |
| Several elements moving on one event                  | `emil-choreograph`                                                                       | choreography-roles                              |
| A drag, swipe or sheet                                | `emil-gestures`, `emil-apple-design`                                                     | hand-built-gestures, fluid-interfaces           |
| An animation that breaks when interrupted             | `emil-interrupt-ui`                                                                      | motion-mechanics, "Interruptible at any moment" |
| Delays, thresholds, hover intent, timers              | `emil-interaction-details`                                                               | component-polish                                |
| Dropped frames, long lists, jank                      | `emil-performance`                                                                       | motion-mechanics, "Performance"                 |
| Finding motion to add, remove or improve              | `emil-find-animation-opportunities`, `emil-remove-animations`, `emil-improve-animations` | motion-opportunities                            |
| Hierarchy, spacing, a layout that looks off           | `emil-design-foundations`                                                                | `ui-design`, "Composition"                      |
| Type, colour, shadows and borders                     | `emil-typography`, `emil-color`, `emil-surfaces`                                         | interaction-style                               |
| Forms, inputs, buttons                                | `emil-forms-and-inputs`                                                                  | `ui-review`, "Forms"                            |
| A reusable component's props                          | `emil-component-design`                                                                  | component-polish                                |
| A finished screen that still feels cheap              | `emil-ui-polish`                                                                         | component-polish, interaction-style             |
| A web app that feels wrong on a phone                 | `emil-mobile-native`                                                                     | mobile-native-feel                              |
| Content that jumps as it loads or updates             | `emil-fix-layout-shift`                                                                  | steady-layout, shift-causes                     |
| Worst-case data, fixtures, edge cases                 | `emil-break-ui`                                                                          | stress-testing, worst-case-values               |
| Comparing several versions before deciding            | `emil-prototype`, `emil-ui-research`, `emil-get-creative`                                | interface-options                               |
| The name of an effect the user describes              | `emil-animation-vocabulary`, `emil-design-vocabulary`                                    | motion-vocabulary                               |
| Turning the user's corrections into rules             | `emil-learn-taste`                                                                       | corrections-into-rules                          |
| Reviewing interface work, and generated-looking tells | `emil-ui-review`, `emil-review-animations`, `emil-unslop-design`                         | `ui-review` and its rule file                   |
| Before a launch                                       | `emil-prep-for-prod`                                                                     | `ui-review`, and `ui-marketing` for its pages   |
| Anything else, or two that both seem to fit           | `emil-ask-emil`                                                                          | this table                                      |

## Rules that win over both sets

The skills are written for any web project. Where one disagrees with this list, this list wins. On a question of taste the list does not settle, Emil's skill wins over any other skill in this tree.

- **Style with CSS Modules and the `--ds-*` tokens.** Many paid files give Tailwind classes. Take the value and the reason, and write it as a token and a class in the component's module. Never add Tailwind.
- **Durations and curves are tokens**: one per band (`--ds-duration-press`, `-fast`, `-medium`, `-slow`, `-exit`) and one per curve (`--ds-ease-*`). A component that writes a literal is a finding. A brand's tempo and character are set once, in the tokens.
- **A state change the user causes animates by default.** Keyboard actions, typing and what is seen dozens of times a session stay instant.
- **`transition` names each property**, never `all`.
- **Animate Base UI parts in CSS** off `data-starting-style`, `data-ending-style` and `--transform-origin`. Use the wrapped part from the UI package before building a drawer, menu, dialog or toast by hand.
- **`motion` comes only from the UI package's `Motion` barrel**, and a new animation adds no second engine (`ui-primitives`, "Animation").
- **A library a skill recommends is a new dependency**: a decision for the user, under `.agents/skills/package-management/SKILL.md`. That includes Sonner, Vaul, leva and Lapse.
- **`.agents/skills/accessibility/SKILL.md` wins on accessibility.** Under reduced motion, movement is removed or replaced, never only shortened. Touch targets aim for 44 px, and 24 px is the floor a finding cites.
- **`.agents/skills/performance/SKILL.md` and `.agents/skills/seo/SKILL.md` win on a public route**, and `.agents/skills/security/SKILL.md` everywhere.
- **Fonts and images go through the framework** (`.agents/skills/nextjs/SKILL.md`), whatever markup an example shows.
- **The brand record takes the place of `DESIGN.md`** (`ui-design`, "One brand, owned by the UI package"). A paid skill that reads or writes `DESIGN.md` uses the brand record.
- **`emil-design-system-setup` does not replace `ui-primitives`.** Take ideas from it. Do not let it add a second token source, a validator or a hook unless the user asks.
- **A skill that wants to install a package, edit `.claude/settings.json`, add an MCP server or run its bundled script asks the user first.** Read a script before running it.
- **Where a skill says to report and wait**, a defect on a screen the task touches is still fixed in the task (`.agents/skills/ui-review/SKILL.md`, "Reporting"). A choice with more than one right answer goes to the user.
- **A skill's scripted opening line or output format is dropped.** Findings use the format in `.agents/skills/agent-code-review/SKILL.md`.

## Motion tokens

These hold whichever set the checkout uses. A brand sets its own values inside them.

| Interaction                                | Duration      | Band     |
| ------------------------------------------ | ------------- | -------- |
| Press feedback                             | 100 to 160 ms | `press`  |
| Hover colour or opacity                    | up to 150 ms  | `fast`   |
| Tooltip, small popover                     | 125 to 150 ms | `fast`   |
| Dropdown, select, menu, popover, accordion | 150 to 250 ms | `medium` |
| Dialog, drawer, sheet, toast               | 200 to 500 ms | `slow`   |
| Exit of a `medium` or `slow` part          | 125 to 150 ms | `exit`   |
| Marketing or explanatory motion            | may be longer | per case |

A part on the `fast` band closes at once or on `press`. It does not use `exit`, which is no shorter than its entrance.

| Motion                                         | Curve       | Suggested token value                               |
| ---------------------------------------------- | ----------- | --------------------------------------------------- |
| Entering or leaving, and the default           | ease-out    | `--ds-ease-out: cubic-bezier(0.23, 1, 0.32, 1)`     |
| Moving or morphing on screen                   | ease-in-out | `--ds-ease-in-out: cubic-bezier(0.77, 0, 0.175, 1)` |
| Drawer or sheet                                | drawer      | `--ds-ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`  |
| Hover and colour                               | `ease`      | the keyword                                         |
| Constant motion: progress, marquee, hold timer | `linear`    | the keyword                                         |

### Bounce and pending feedback

- **No bounce unless force was applied.** A spring starts at `{ type: "spring", duration: 0.35, bounce: 0 }`. A bounce of 0.1 to 0.3 is for the release of a drag, or a moment a user rarely sees. The same element closed by a button gets none. An entrance bounces only when the brand record says the character is expressive.
- **The space is held at once, and the spinner waits.** Reserve the result's final size the moment the work starts. Show a spinner or skeleton in it only after about 300 ms, since a shorter one flashes and reads as a glitch. The press state answers the click meanwhile.

### Theme-level character

A brand's motion is set once in the tokens, like its colour (`ui-design`, "One brand, owned by the UI package"). The character comes from the subject and the brand record, inside the limits here: the duration bands, the easing rules, the performance rules and reduced motion. Two token-level settings carry it:

- **Tempo**: one multiplier every duration token is scaled by, each band holding a minimum and maximum so no value leaves its range.
- **Character**: which easing set and spring values the tokens hold. Crisp means no overshoot and durations at the short end. Expressive also allows bounce on entrances. Exits and fades never overshoot in any character.

A finance tool used all day is crisp and fast. A playful consumer product can be bouncier. A component that overrides a duration or curve to change its character is a finding: change the token.

## The free rules

Read these only when the paid set is absent.

- `motion-mechanics` - what animates, durations, easing, enter and exit, press and hover, springs, performance, reduced motion
- `choreography-roles` - several elements moving on one event
- `hand-built-gestures` - drag and swipe: tracking, release, velocity, rubber-banding
- `fluid-interfaces` - response, interruptibility, momentum, materials and depth
- `motion-opportunities` - where motion is missing and what to remove
- `motion-vocabulary` - the names of motion effects
- `interaction-style` - the restrained look, type details, marketing pages in this style
- `component-polish` - the details expected on each kind of component
- `mobile-native-feel` - the fixes that make a web app feel installed on a phone
- `steady-layout` - building so nothing moves, and finding a shift
- `shift-causes` - causes of a shift, by what arrives late
- `stress-testing` - the procedure for worst-case data, and what counts as broken
- `worst-case-values` - example values by kind
- `interface-options` - building a few versions for the user to choose from
- `corrections-into-rules` - turning a correction into a rule in the brand record

## Installing, updating and removing the paid set

The user runs these in their own terminal, because the first asks for their token without showing it. **Each member of a team uses their own token**, since the licence is personal. Never ask for a token in chat, and never put one in a command, a file or a log.

```bash
node .agents/scripts/emil-skills.mts
```

- The prompt takes the token alone, or the whole command from aiforui.dev (`npx @aiforui/install@latest --token=...`), and reads the token out of it. The pasted command itself is not run.
- Pressing Enter at the prompt keeps the free rules.
- `--update` fetches the current versions and asks for the token again, since it is never stored.
- `--remove` deletes the paid skills and goes back to the free rules.
- `--from <checkout>` copies them from the same person's other checkout, with no token. Worktree setup uses it, because ignored files do not follow a new worktree.

The script leaves out the skills that overlap this tree (`emil-unslop-writing`, which `writing-style` covers) or do not apply (`emil-animate-expo`, unless the project uses React Native).

## Related

- What a screen is, and the brand record: `.agents/skills/ui-design/SKILL.md`
- The audit after a change: `.agents/skills/ui-review/SKILL.md`
- Marketing pages: `.agents/skills/ui-marketing/SKILL.md`
