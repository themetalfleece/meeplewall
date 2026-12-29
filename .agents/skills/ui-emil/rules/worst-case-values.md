---
title: Worst-case values by kind
tags: fixtures, edge-cases, content, i18n
---

## Worst-case values by kind

Realistic values that break an interface, grouped by the kind of value a component renders. Use the rows that match the fields in your list. Each is something a real person could produce. Replace an example with the real limit from the schema where one exists.

Emails and URLs use `example.com`, `example.org` or `.test`.

### People and names

| Value                                  | Tends to break                                                                      |
| -------------------------------------- | ----------------------------------------------------------------------------------- |
| `Aleksandra Wiśniewska-Kowalczyk`      | Long, hyphenated, with diacritics: wraps, and the hyphen is a break point           |
| `Christopher Alexander Montgomery III` | A suffix: first-and-last initials give "CI"                                         |
| `Jo`                                   | Leaves a name column mostly empty                                                   |
| `J`                                    | One-character initials, and a tiny target when the name is the link                 |
| `Ólafur Darri Ólafsson`                | A leading accented capital: sorting, uppercasing, initials                          |
| `Đặng Thị Ngọc Hân`                    | Stacked diacritics clipped by a tight line height with hidden overflow              |
| `王秀英`                               | No spaces: "first and last word" logic finds one word, and the text breaks anywhere |
| `نور الهدى عبد الرحمن`                 | Right-to-left: punctuation and icons land on the wrong side without `dir="auto"`    |
| `Seán O'Brien-Ó Súilleabháin`          | An apostrophe and accents: escaping, initials, search                               |
| `María José de la Cruz y Fernández`    | Lowercase particles: initials, sorting by "last name"                               |
| `dana`                                 | All lowercase: initials should still be capitals                                    |
| `🦊 Fox`                               | An emoji first: the first code unit is half a character                             |
| `👩🏽‍💻 Priya`                             | A joined emoji sequence: slicing by length splits it                                |
| ` Sam   Lee`                           | Leading, trailing and repeated spaces: initials from empty words                    |
| no name, only an email                 | The fallback itself                                                                 |

### Emails, URLs and identifiers

These have no spaces, so the browser has nowhere to wrap them.

| Value                                                                                        | Tends to break                                                           |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `bartholomew.fitzgerald@northwind-industries-holdings.example.com`                           | Pushes every sibling off the row                                         |
| `a@b.test`                                                                                   | A layout that assumed a long email looks empty                           |
| `first.last+billing-notifications@example.com`                                               | Validation that rejects `+`, truncation that hides the part that matters |
| `ops@sub.department.region.example.test`                                                     | Logic that extracts "the domain"                                         |
| `https://example.com/workspaces/a/projects/q3-launch/docs/9f8e7d6c?tab=comments&filter=open` | Overflow, and end truncation hides the part that differs                 |
| `9f8e7d6c-5b4a-4c3d-8e2f-1a0b9c8d7e6f`                                                       | A candidate for middle truncation                                        |
| `Q3 Board Deck FINAL (revised) v12 [approved by legal].pdf`                                  | End truncation hides the version and the extension                       |
| `IMG_20250914_183022_HDR_portrait_edited_edited.HEIC`                                        | Unbreakable, with an uppercase extension                                 |
| a one-character handle, and the longest handle allowed                                       | Both extremes of one field                                               |

### Labels, titles and copy from data

| Value                                                     | Tends to break                                            |
| --------------------------------------------------------- | --------------------------------------------------------- |
| `Senior Product Design Engineer, Platform Infrastructure` | Three lines in a secondary slot                           |
| `Invitation expired 12 days ago`                          | A status badge that wraps or squeezes the name beside it  |
| `Benachrichtigungseinstellungen`                          | A 30-letter compound with no break point                  |
| `Paramètres de confidentialité et de sécurité`            | Interface copy runs about a third longer in translation   |
| twelve tags on one item                                   | A wall of tags: needs an overflow count                   |
| one tag wider than its container                          | A single tag that cannot fit                              |
| `Untitled`, an empty string, only spaces                  | A collapsed heading or a zero-height row                  |
| `<script>alert(1)</script>`, `&amp;`, `**bold**`          | Escaping: each must render as literal text                |
| a newline inside a one-line field                         | A doubled row height, or the second line silently dropped |
| a 2,000-character pasted description                      | Clamping, "show more", a growing text area                |

### Numbers and money

| Value                                                                   | Tends to break                                                           |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `0`                                                                     | Zero states, an empty progress bar, a division by zero in a percentage   |
| `1`                                                                     | Plurals                                                                  |
| `1284`                                                                  | Needs a group separator                                                  |
| `1000000`                                                               | The width of a count badge: a compact form where precision is not needed |
| `12345678.9` as an amount                                               | Overflows a totals column                                                |
| `-42.5`                                                                 | The minus sign, colour logic, accounting formats                         |
| the sum of `0.1` and `0.2`                                              | A long float rendered raw                                                |
| `142%` and `-3%`                                                        | Bars and meters past their bounds                                        |
| a missing value, and not-a-number                                       | Rendered literally                                                       |
| the same count in a locale with other separators                        | Hand-written separators are wrong for many readers                       |
| an amount in a currency with no minor unit, and one with three decimals | Two fixed decimals assumed                                               |
| an amount in a currency other than the locale's own                     | The symbol's place, and a symbol that is ambiguous                       |
| a value that goes from `99` to `100` while shown                        | A width jump and jitter                                                  |

### Collections

| Value                                   | Tends to break                                                |
| --------------------------------------- | ------------------------------------------------------------- |
| 0 items                                 | The empty state, and whether there is one                     |
| 1 item                                  | A grid that looks broken with one card, "1 of 1"              |
| exactly a page, and a page plus one     | Off-by-one in the count line, an empty second page            |
| the realistic maximum, unpaginated      | Scrolling, render time and memory                             |
| one item ten times the size of the rest | Rows that stretch to the tallest item                         |
| items with identical names              | A list where the name is the only thing that tells them apart |

### Time

| Value                                    | Tends to break                                                |
| ---------------------------------------- | ------------------------------------------------------------- |
| now                                      | "0 seconds ago"                                               |
| 12 days, 11 months and 3 years ago       | Relative-time thresholds: an absolute date after about a week |
| a future date                            | A negative "ago"                                              |
| a zero timestamp                         | Shown as a real date in 1970                                  |
| an instant near midnight with an offset  | A different day in the viewer's zone                          |
| a duration of more than a thousand hours | Formatting that never rolls up to days                        |

### Images and media

| Value                                            | Tends to break                                           |
| ------------------------------------------------ | -------------------------------------------------------- |
| an avatar URL that fails                         | A broken-image icon where the fallback should be         |
| no avatar                                        | The fallback: initials, colour, the same size as a photo |
| a 4000 by 200 image as an avatar or cover        | Distortion                                               |
| a 200 by 4000 image                              | The same on the other axis, and a card's height          |
| a transparent logo, a dark logo on a dark scheme | Invisible against the background                         |
| an image that loads slowly                       | A layout shift where no size is reserved                 |

### States

| Value                                 | Tends to break                                              |
| ------------------------------------- | ----------------------------------------------------------- |
| loading                               | A skeleton that does not match the final layout             |
| an error from the server              | No error state, or a raw exception message                  |
| partly filled records among full ones | Misaligned rows                                             |
| every status in one list              | Badges of different widths                                  |
| no permission                         | Whether a row with disabled actions still lays out the same |
| the current user in the list          | A "you" label, and actions that should not apply to oneself |

### Environment

Not data, and checked the same way: switch to the worst case, then change these.

| Condition                          | Tends to break                                                |
| ---------------------------------- | ------------------------------------------------------------- |
| a 320 px container                 | Every overflow above, at once                                 |
| a narrow sidebar placement         | A component designed at full width, reused in a 280 px column |
| a 2560 px screen                   | Lines too long to read, content stranded on one side          |
| 200% zoom, or a large text setting | Fixed heights that clip growing text                          |
| each colour scheme                 | Literal colours, invisible borders and logos                  |
| `dir="rtl"`                        | Icons, chevrons, padding and the order of trailing actions    |
| a touch device                     | Actions that appear only on hover                             |
