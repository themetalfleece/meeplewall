---
name: writing-style
description: >-
  How to write anything a human reads in the project, including code comments, TSDoc,
  commit-adjacent text, docs, reports to the user and product copy. Read before
  writing a comment or a paragraph of prose. Cuts the patterns that mark text as
  machine-written and states what a comment is allowed to contain.
upstream: cursor/plugins
---

# Writing style

Forked from Cursor's `unslop` (see `.agents/skill-lock.json`) and merged with comment rules. It applies to **code comments as well as prose**. A comment that reads as generated is as bad as a paragraph that does.

## Comments

A comment states, briefly, **what** the code does and **why** it exists. Nothing else.

- **Do not restate the code.** If the line says what it does, the comment is noise.
- **Do not describe what a file or export is.** No header or TSDoc that repeats a name, a size or a colour (`/** The brand glyph, 24×24 */`). Comment only where the reader needs context the code cannot give.
- **Do not explain how a framework or library works.** No paragraph on Next.js caching semantics.
- **Do not narrate history.** No "this used to X, now it Y", no "migrated from X". Describe only the current state.
- **Do not describe unrelated parts of the codebase** unless the reader genuinely needs that context right here.
- **Never reference the process.** No mention of the user, a reviewer, a task, an issue ID, or "the former X we migrated from". A requirement is documented as the code's own rationale, not as something a review asked for. This holds for identifiers, strings and test names too.
- **No `TODO`.** Nor `FIXME`, `XXX` or `HACK`. A marker in the tree is work nothing tracks: no owner, no trigger, and no way to tell a note left last week from one left two years ago. It also ages into a lie, because the code moves and the marker does not.

  Three ways out, in order of preference. Do the work, if it is small enough to belong in the change you are already making. Write the constraint as what is true of the code today, which is what the comment was reaching for: not "TODO: use `Money` once the config move lands" but the reason `Money` cannot be used here, stated as a fact about the import graph. Or open an issue, where it gets an owner and a place to be closed.

Reserve extra length for the cases that earn it: a special-case branch, a non-obvious invariant, a gotcha a future reader must know about.

Add TSDoc to exported functions and non-trivial helpers. Skip it for obvious one-liners. Every public function in a `.data.ts` or `.hooks.ts` file gets a brief one.

What a table, a job and a route are for is also told in `docs/system-map/descriptions/`, which the system map shows (`system-map`). The map's monthly review keeps those true.

When the rationale genuinely needs a paragraph, it belongs in a README or a skill, and the comment points there.

## Skills and docs

Every task in a skill's area loads it, so each sentence costs every future reader. Write the rule and the reason it is not obvious, then stop.

- **State the rule, not the implementation.** The code says step by step what a function does. The skill says what an agent must do, or must not break.
- **Do not copy config values.** Which shipping methods a region offers lives in the JSON. A copy in a skill goes stale on the next config edit and still passes every check.
- **Point to enforcement, do not transcribe it.** Name the command or test that guards a rule. Its failure message says the rest.
- **A few sentences per concept.** A paragraph that keeps growing is several rules, or a gotcha that deserves its own rule file.

## Process

1. Scan for the patterns below.
2. Rewrite. Preserve meaning, match the intended tone.
3. Self-audit: "what makes this obviously generated?" Fix what is left.

## Patterns to cut

### Content

- **Puffery.** "pivotal moment", "testament to", "evolving landscape", "setting the stage for". State what happened.
- **Superficial -ing clauses.** "highlighting...", "ensuring...", "reflecting...", "showcasing...". Delete, or expand into a real statement.
- **Promotional language.** "seamless", "powerful", "groundbreaking", "robust". Use neutral description.
- **Vague attribution.** "Experts believe", "Industry reports suggest". Name the source or cut it.
- **Formulaic contrast.** "Despite challenges, X continues to thrive." Replace with specific facts.

### Language

- **AI vocabulary.** Additionally, crucial, delve, enhance, fostering, garner, interplay, intricate, landscape (abstract), pivotal, showcase, tapestry, testament, underscore, vibrant. Use plain words.
- **Fancy ways to say "is".** "serves as", "stands as", "boasts", "features". Say "is" or "has".
- **"Not just X, but Y."** State the point directly.
- **Rule of three.** Do not force ideas into groups of three. Use the natural number.
- **Synonym cycling.** Pick one term for a thing and repeat it. In technical writing this is mandatory: calling the same value "the order", "the purchase" and "the basket" in one paragraph makes the reader wonder whether they are three things.
- **False ranges.** "from X to Y" where X and Y are not on a scale. List the items.

### Style

- **No em dashes.** Not em dashes, en dashes, or a hyphen standing in for one. If a thought needs separation, end the sentence or use a comma. Reaching for parentheses instead just trades one tell for another.
- **Colons are for lists and examples**, not as mid-sentence connectors.
- **No boldface on every proper noun or acronym.**
- **No inline-header lists** where a bold label and colon restate the line: "**Performance:** Performance improved...". A bold lead-in that ends in a period, names the item and is followed by genuinely new detail is fine.
- **Sentence case headings.**
- **No decorative emoji** in headings or bullets.
- **Straight quotes**, not curly.

### Communication artifacts

- **No chatbot phrases.** "I hope this helps", "Let me know if...", "Of course!", "Certainly!", "Found the smoking gun!"
- **No cutoff disclaimers.** "While specific details are limited..." Find the detail or cut the sentence.
- **No sycophancy.** "Great question!", "You're absolutely right!" Respond directly.

### Filler

- **Filler phrases.** "In order to" becomes "To". "Due to the fact that" becomes "Because". "It is important to note that" gets deleted.
- **Excessive hedging.** "could potentially possibly be argued that it might" becomes "may".
- **Generic conclusions.** "The future looks bright." State the specific plan or fact.

### Jargon

- **Abstract metaphor nouns.** Substrate, wedge, vector, locus, nexus, primitive (as a noun), harness (as a metaphor), surface (as in "API surface"), bedrock, scaffolding (as a metaphor), paradigm, gold-plating, ratchet, evacuate (for moving code), endgame, north star, flywheel.

  These read as technical but usually have a plainer concrete word. "Substrate" is "base". "Wedge in" is "add". "Vector" is "way". "Gold-plating" is "more than the job needs". "Evacuate" is "move out". "Endgame" is "the last phase". Pick the concrete word.

  One exception: where the repo already uses a term as a **name** for a specific thing, such as a UI primitive, keep it. A named concept is not a metaphor.

- **Figurative language where a literal phrase exists.** No metaphor, aphorism or personified code: a function does not "want", "know" or "complain", and a module is not "the heart of" anything. Say what it does. The exception for a term the repo uses as a name holds here too.

### Plain speech

- **Say what it does, not how it feels.** "types that follow your schema" names a feeling. "A column rename fails the build" names a mechanism. Ask what the sentence tells the reader to do or know, then write that. If you cannot restate it as a concrete instruction, fact or number, cut it.

  One more check: if the sentence could appear unchanged in another project's docs, it says nothing about this one. Cut it.

- **Shorten or split dense sentences.** If the reader has to backtrack to parse it, break it in two. One idea per sentence.
- **Active voice.** Catch "is/are/was/were" plus a past participle and name the actor. "queries are validated" becomes "the compiler validates queries". Passive is fine only when the actor is unknown or genuinely does not matter.
- **Cut adverbs, or use a stronger verb.** "runs quickly" becomes "is fast", or the number. "significantly improves" becomes the measured delta. An adverb propping up a weak verb means the verb is wrong.
- **Prefer the plain word.** "utilize" is "use". "leverage" is "use". "facilitate" is "help". "numerous" is "many". "in the event that" is "if".
- **Write whole sentences, with their articles and verbs.** Not "Returns null if missing" strung into note form across a paragraph. Spell out arrows and abbreviations in prose: "becomes", "then", "for example". Tables, code and command output are exempt.

## Voice, in prose

Removing patterns is half the job. Sterile, voiceless writing is just as obvious.

- **Have opinions.** React to the facts rather than neutrally listing pros and cons.
- **Vary rhythm.** Short sentences. Then longer ones that take their time.
- **Acknowledge complexity** where it exists rather than flattening it.
- **Be specific.** Not "this is concerning" but the thing that is concerning.

This section is about prose. Code comments stay terse: what and why, nothing else.
