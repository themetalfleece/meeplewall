---
title: Abuse limits
tags: security, rate-limiting, cost, enumeration
---

## Abuse limits

General-purpose security reviews leave rate limiting out. It is in scope here, because an unlimited action is how an account is guessed, a list is scraped and a bill is run up.

**An entry point needs a limit when a call can do one of these:**

- test a secret: sign-in, password reset, a one-time code, an invite or coupon code
- send something to a person: email, SMS, a notification
- cost money per call: an LLM or other paid API, a payment attempt, a report or export
- create rows without bound: sign-up, comments, uploads
- reveal whether something exists: "is this email registered"

For each, the proof table (`endpoint-proof`) names where the limit is applied. Use the project's limiter, named in `SECURITY_MODEL.md`. Do not write a second one.

- **Key the limit on what the attacker cannot rotate cheaply.** The account for signed-in calls. For anonymous ones the IP plus the target, such as the email being tried, so one address cannot try many passwords and many addresses cannot try one account. Key an IPv6 address on its /64, since one host commonly holds the whole range.
- **Take the client address from the platform's trusted value**, never from a raw forwarding header, which the client sets.
- **An in-memory counter is not a limit on serverless.** Each instance has its own. The store is shared.
- **Bound the size as well as the rate.** A maximum body size, page size, array length and file size, and a timeout on the upstream call.
- **Every accepted value has both bounds and one canonical form.** Each number, string, date and id pattern a schema, a setting or a form accepts has a minimum and a maximum, and is normalised once on the way in: lowercase ids, trimmed and NFC-normalised text, a date with all its parts. This includes admin-only settings. A value with no upper bound fails later as a 500.
- **Answer the same way whether or not the thing exists**, in content and roughly in time, for sign-in, reset and invite flows.
- **Say what happens at the limit.** The user sees a message that tells them when to retry. That copy is a product decision: ask it at intake.

Whether an entry point outside this list needs a limit is a judgement on cost and exposure. When unsure, ask the user at intake instead of adding one unasked.
