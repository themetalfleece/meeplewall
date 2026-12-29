---
title: Privacy review
tags: review, privacy, consent, personal-data
---

## Privacy review

Read `.agents/skills/privacy/SKILL.md` and the project's `SECURITY_MODEL.md` and specs for the inventory, the regions served and the consent approach.

For everything the diff adds, answer from the code:

- **A new field, column or form input that holds personal data.** Is it in the inventory with a purpose and a retention period? Is it more precise than its purpose needs? Does the export include it and does erasure remove it? A field missing from any of the three is a finding.
- **A new cookie or use of browser storage.** Is it strictly necessary? If not, where is it gated on consent, and what removes it on withdrawal?
- **A new script, SDK, embed, pixel or font from a third party.** Where is it gated on consent? Is it on a page that handles sensitive data? Is the vendor in the inventory?
- **A new analytics event, log line or error report.** What personal data is in its payload, including in a URL or a free-text property?
- **A new use of existing data.** Does the purpose recorded for that data cover it?
- **A change to sign-up, sign-out, account deletion or the consent interface.** Is refusing still as easy as accepting, and deleting as easy as signing up?

Whether a use is lawful is not yours to judge. Report the fact: what is collected, where it goes, what gates it. A missing decision is a question for the user.

List under "Follow-ups" the proof steps from the skill that this change calls for: the clean-profile consent test, the erasure test, the export test.
