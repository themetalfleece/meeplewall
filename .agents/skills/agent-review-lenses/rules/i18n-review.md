---
title: Internationalisation review
tags: review, i18n, formatting, layout
---

## Internationalisation review

Read `.agents/skills/i18n/SKILL.md` and the project's specs for the supported locales. In a one-locale project, check formatting and layout only.

Search the diff for:

- **A user-facing string outside the message system**, including `alt`, `aria-label`, `placeholder`, `title`, thrown messages that reach the interface, and metadata.
- **A sentence assembled from parts**: concatenation, a template literal joining translated pieces, a ternary on a count.
- **A formatter with no locale**, a hand-built date or number, a hardcoded currency symbol, a currency taken from the locale, or a time rendered without a zone.
- **A sort or comparison of text** with the default comparator.
- **A physical direction in CSS**: left, right, and their margin, padding, border and inset forms.
- **A fixed width or height on a container of text.**
- **An edit to a locale other than the source.**
- **Server-produced words** sent to the client where a key or code should be.
- **A new stored field that holds words**, with no decision on whether it is translated.
- With several locales: a route that does not validate its locale segment, a page with no alternates, and an email rendered without the recipient's locale.

A finding names the string or the call and what a user in another locale would see.
