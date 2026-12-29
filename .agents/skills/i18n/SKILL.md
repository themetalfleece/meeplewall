---
name: i18n
description: >-
  Read before adding or changing user-facing text, formatting a date, number
  or amount, sorting text, or writing CSS with a left or right in it. Also for
  locale routing, translated metadata, emails and any i18n or translation
  question. The formatting and layout rules apply in a one-locale project too.
  Covers messages, plurals, formatting, routing, layout direction, text
  outside the interface, and who translates.
---

# Internationalisation

A product with one locale still follows "Formatting" and "Layout" below: they are how the code should be written anyway, and they are what makes adding a second locale a content task and not a rewrite.

The project's i18n library decides the mechanics: how messages are declared, loaded and typed. Read its docs for the installed version before writing a message (`.agents/skills/find-docs/SKILL.md`), and record the project's conventions for it in a project skill of its own. Next.js's own guide for locale routing is in the installed docs (`.agents/skills/nextjs/SKILL.md`).

## Messages

- **Every string a user sees goes through the message system.** That includes `alt` text, `aria-label`, placeholders, titles, error messages and toasts.
- **Never build a sentence by joining pieces.** Word order differs between languages. One message holds the whole sentence, with named placeholders for the values.
- **Plurals and gender use the message format's own syntax** (ICU plural and select). Never `count === 1 ? ... : ...`: other languages have more categories than two, and which numbers fall in each differs. Use the exact-match form for a special zero message, since most languages have no `zero` category and it never matches there.
- **Placeholders are code.** A translator may move one and must not rename it.
- **Give translators context**: a description for any message whose meaning is unclear alone, such as a single word that could be a noun or a verb.
- **A message key or its source text is stable.** Changing the meaning of an existing message means a new message, or every translation is silently wrong.
- **Do not reuse a message because the English is the same.** "Open" the verb and "Open" the status are different messages.

## Who translates

**Edit the source locale only.** An agent does not write or machine-translate the other locales to make a check pass or a screen look complete. Missing translations are reported and fall back as the project has configured. Whether translations are done by people, a vendor or a model, and who reviews them, is the user's decision at kickoff.

## Formatting

- **Money and instants are displayed through the project's value objects** (`.agents/skills/data-modeling/SKILL.md`), never through a formatter called directly. They own the rounding and the zone: a currency formatter rounds half up by default, which shows a balance as more than it is.
- **Other numbers, lists and relative times are formatted with `Intl` or the i18n library**, never by hand and never with a hardcoded pattern.
- **Always pass the locale.** A formatter called without one uses the runtime's default, which differs between the server and the browser and causes a hydration mismatch.
- **Time zones.** Store instants in UTC. Render in the viewer's zone, passed explicitly: the server's zone is not the user's. A date without a time, such as a birthday, is not an instant and must not shift across zones.
- **Money.** The currency comes from the data, never from the locale: a French user can hold a dollar balance.
- **Sorting and comparing text use a collator** for the locale. Case conversion is locale-aware too.
- **Do not parse a formatted value back.** Keep the raw value and format at the edge.
- **Names, addresses and phone numbers** have no universal shape. One name field, flexible address lines, no assumption that a postcode exists.

## Routing

With more than one locale:

- The locale is a segment of the URL, so each language has its own address that can be linked, cached and indexed. Negotiate the first visit from the request's language header, never from the IP address, and remember an explicit choice.
- **Validate the locale segment** against the supported list and return not-found for anything else.
- Set `lang`, and `dir` for right-to-left locales, on the document from that segment.
- **A locale switcher keeps the person on the same page**, including its path and query.
- Each page lists its alternates for every locale, itself included, and a default. `.agents/skills/seo/SKILL.md` has the rules that make a search engine accept the set.
- **Cached and static output is per locale.** The locale is part of the route or of the cache key, and a redirect chosen from the request's language header is never cached for everyone.
- Slugs and paths are translated only if the spec says so. That is a product decision with redirect consequences.

## Layout

- **Use logical CSS properties**: `margin-inline-start`, `padding-inline`, `inset-inline-end`, `text-align: start`, never left and right. This is the rule in a one-locale project too.
- **Leave room.** Translated text is often a third longer and sometimes much shorter. No fixed widths on text containers, no truncation that hides meaning (`.agents/skills/ui-review/SKILL.md`).
- **In right-to-left locales the layout mirrors**, and so do directional icons such as arrows and chevrons. Media controls, clocks and brand marks do not.
- Do not put text in images.
- **Check with a pseudo-locale** where the library offers one: an accented, lengthened version of the source that shows hardcoded strings and overflow at a glance, and a mirrored one for direction.
- Fonts cover the scripts of every supported locale.

## Text outside the interface

The same rules reach every place a person reads the product's words:

- **Metadata**: titles, descriptions and Open Graph text and images, per locale.
- **Emails, notifications and documents**, rendered in the recipient's locale, which is stored with the account since no request carries it.
- **Errors and validation messages** produced on the server. Return a code or a message key, and render the words where the locale is known.
- **Strings held in the database or config**, such as plan names and categories. Decide per field whether it is translated and where the translations live. That is a data-model decision for intake.
- The sitemap, structured data and the language of search and sorting.

## Proving it

- A lint rule or a test that fails on a hardcoded user-facing string, where the library provides one.
- A check that every message used exists in the source locale, and a report of what each other locale is missing.
- The rendered checks in `ui-review`, run once in the longest and once in a right-to-left locale when the product has one.

## What needs asking

At kickoff: the locales, the default, the currencies and time zones, who translates and reviews, whether URLs are translated, and whether right-to-left is in scope. At intake: any new string whose meaning needs context, any new stored field that holds words, and any format the spec left unstated.
