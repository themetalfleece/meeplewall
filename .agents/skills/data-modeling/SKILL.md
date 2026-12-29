---
name: data-modeling
description: >-
  When to wrap related data in a class instead of passing raw fields to a sprawl
  of free functions, and how to model money, identifiers, instants and lengths
  of time as value objects (Money, a typed id or address, Timestamp, Duration).
  Read before adding a helper that takes the same shape as several existing
  helpers, before passing an integer amount and its decimals or currency
  together, or before formatting an amount, identifier or time.
---

# Data modeling

## Wrap related data in a class

When one conceptual entity has many associated computations that would otherwise be passed as raw fields to a sprawl of helpers, wrap it in a class: data on the constructor, derivations as getters and methods.

`Money` (an amount plus its currency), `Timestamp` (one instant) and an `Order` built from an API record are all this pattern. A detail page that grew two dozen free functions over one wire record is the usual place it pays off: they collapse into one class.

**Trigger.** More than roughly 5 free functions all read the same shape of input (an order record, a price pair, a user account), or call sites repeatedly destructure the same fields and pass them around.

**Do not trigger** for one-off helpers, pure transforms, or anything with no persistent context.

**Shape.**

- Place the class in `lib/<domain>/<entity>.ts` with a co-located `<entity>.test.ts`.
- The constructor takes a single options object, so the call site reads `new Invoice({ order, payments })`.
- Use `private` or `#` for internal state, never an underscore prefix.
- Getters for derived values (`get isOverdue()`). Methods only for actions or parameterised reads. Statics for construction (`Money.fromMinorUnits`, `Money.fromDecimal`).
- Public API gets TSDoc.

Every free function in that file which only serves the class moves onto it. See `.agents/skills/component-structure/SKILL.md`.

Before writing one, check the project's shared packages for an existing value object. See `.agents/skills/shared-libraries/SKILL.md`.

## Money

**An amount of money is always a value object.** Never pass a raw integer plus its `decimals` or `currency` between functions. The pair separates at the first call site that forwards one half, and an amount read at the wrong scale is wrong by orders of magnitude without failing any type check.

- **Store integer minor units** (`bigint`) with the currency and its scale. Never a float.
- **Construct through statics** that name the input: `Money.fromMinorUnits`, `Money.fromDecimal` for a decimal string, and a parser for user-entered text that returns `null` when the text is not an amount.
- **Convert through methods.** Re-scale or re-price with a method on the class, never by hand-shifting a `bigint` at a call site.
- **Keep the instance immutable.** Arithmetic returns a new instance.

**Display through one method that returns every spelling a surface needs.** For example `toDisplay({ maxDecimals })` returns a plain, serializable object, so a call site never concatenates a currency symbol, compares strings for a `~`, or parses a display string back into a number:

- The grouped figure (`1,234.5`), the figure with its symbol, a full-precision spelling for a hover title, and the exact value.
- An ungrouped figure, and a flag for an amount too small to print: it reads as the bound it sits under (`<0.01`), never `0`.
- A flag and an approximate spelling (`~1.99`) for a cut that hides digits the default precision would show.

**In a project with more than one locale, the display methods take the locale explicitly** (`.agents/skills/i18n/SKILL.md`), and keep the cut below: a locale-aware formatter rounds half up unless told to truncate.

**Amounts are cut toward zero for display, never rounded up.** A figure must never read as more than it is: a balance of `1.999` shown as `2.00` invites a payment that fails.

Read the class before adding a formatter next to it. A second formatter is how two surfaces come to disagree about the same amount.

## Identifiers and addresses

**An identifier whose format matters is a typed value object, not a raw string.** That covers an order number, an account id, a postal address, an email: anything that is validated, compared, truncated for display or linked.

- **Construction is total.** `fromUnknown` wraps a nullable wire value and always returns an instance. An empty value is a real instance whose `isEmpty` is `true`, so display code never needs a null check.
- **Compare with `equals`**, which owns the format's own rules, such as which parts are case-insensitive. A `===` on two strings gets those wrong.
- **Display and link through the instance**: a `truncated` getter, a `url` getter. Call sites do not slice strings or build URLs.
- **Validate with `isValid`** on the instance, plus statics for user input that arrives before the rest of the context is known.

## Timestamp and Duration

`Timestamp` is one instant in every spelling a page needs: ISO, zone-named local, UTC.

Construction is total. Each static (`fromEpochMs`, `fromEpochSeconds`, `fromIso`, `now`) returns `null` for a value that does not describe an instant, so an unparseable wire field can never reach a formatter as `NaN`.

Read with `epochMs` and `iso`. `format()` states the instant with its zone named (the reader's own by default, or a given `timeZone`), and `formatUtc()` in UTC. **Never render an unlabelled clock time.** A reader in another zone cannot tell which day it refers to.

`Duration` is a length of time, paired with `Timestamp` via `Duration.between({ earlier, later })` and `Duration.since`. `format()` is the compact inline spelling (`"45s"`, `"2m 30s"`, `"HH:MM:SS"`); `formatVerbose()` is the unit-labelled one (`"1 hr 30 min"`). Negative and non-finite values construct to `null`.

## Closed-set dispatch

A branch on a union the wire or the config can grow tests every member and ends in a `never` assertion, and a runtime set of its members is derived from a `Record<TheUnion, true>`. Which unions are in scope, and the worked example, are in `.agents/skills/typescript-style/rules/exhaustive-dispatch.md`.
