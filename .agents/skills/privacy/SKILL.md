---
name: privacy
description: >-
  Read before adding a field or form input that holds personal data, a cookie
  or anything stored in the browser, an analytics event, a third-party script
  or embed, an email capture, a sign-up or an account-deletion flow, and for
  any GDPR, CCPA, consent or cookie-banner question. Covers what may be done
  with personal data: the inventory, collecting less, consent, export and
  erasure, retention, third parties, and how to prove it. Keeping data from
  the wrong people is `security`.
upstream: GoogleChrome/modern-web-guidance
---

# Privacy

`.agents/skills/security/SKILL.md` keeps personal data from the wrong people. This skill is about what the right people, the product itself and its vendors, are allowed to do with it.

The engineering principles are adapted from the privacy guide in Google Chrome's modern-web-guidance (see `.agents/skill-lock.json`). The consent, request and retention rules are ours, written from regulator guidance.

**This skill is not legal advice, and the law differs by region.** Which regions the product serves, which legal basis each use of data rests on, and what the privacy policy says are the user's decisions, taken with whoever advises them. Ask at kickoff and record the answers. Regulator rules on cookies and consent are revised often: check the regulator's current guidance for the regions served before relying on a detail here.

## The inventory

`SECURITY_MODEL.md` lists every field that holds personal data. For each one the project also records:

- **Why it is collected**: the one purpose.
- **The basis**: consent, a contract with the person, a legal duty, or a legitimate interest the user has assessed.
- **How long it is kept**, and what happens at the end.
- **Who else receives it**: each vendor, and where that vendor processes it.

A field with no purpose is not collected. A change that adds a personal-data field adds its row in the same change, and the purpose and retention are intake questions. A field here is any place a person's values end up: a column, a stored token from a sign-in provider, a log field, an error report's context, a job's stored payload or error text. Never log a whole row, a query's bound parameters or a database error's `detail`.

## Collect less

- Ask for the least precise value that does the job: an age bracket, not a date of birth. A country, not an address.
- Do not collect "in case it is useful". Do not make an account a condition of something that works without one.
- **Data collected for one purpose is not used for another** without asking again. A phone number taken for sign-in codes is not a marketing contact.
- Say why at the point of asking, next to the field, in a sentence. Not only in a policy.
- Ask for a browser permission (location, camera, notifications) only after the person has taken an action that needs it, and explain first.

## Consent

Where the law of a served region requires consent for non-essential storage and tracking:

- **Nothing non-essential runs before the person opts in.** No advertising or social script loads, and no non-essential cookie or browser storage is written. Loading a tag and telling it to behave is not the same as not loading it. Know which the project does and why.
- **Refusing is as easy as accepting**: the same prominence, the same number of clicks. No pre-ticked boxes, and consent is not bundled with accepting the terms.
- **Choices are by purpose**, and each purpose is described in plain words.
- **Withdrawing is as easy as giving**, reachable from every page, and it stops the trackers and clears what they stored.
- **Keep a record** of who chose what, when, and under which version of the notice.
- **Honour a browser-level opt-out signal** where the law of a served region gives it effect.
- **Strictly necessary** storage needs no consent: the session, the security token, the consent choice itself, a cart. Whether a given analytics setup counts as exempt varies by regulator. That is a question for the user.

If the project uses a tag manager with a consent mode, the default state is set before any tag loads and updated when the person chooses. Follow the vendor's current documentation for the signals and their order, and write the project's setup into its vendor skill (`.agents/skills/agent-vendor-skills/SKILL.md`).

### Opt-out regions

Some regions work the other way round: collection may start, but the person must be told at the point of collection, and can opt out of their data being sold or shared. Where the product serves one, there is a notice at collection, a working opt-out, and the browser-level opt-out signal is honoured. Which regime applies where is the user's decision.

## People's requests

A person can ask for a copy of their data, for it to be corrected, and for it to be erased. Design for these when the data model is designed, since retrofitting erasure is expensive.

- **Export** gathers everything held about the person, across tables, in a readable format.
- **Erasure reaches everywhere the data went**: every table, caches, search indexes, file storage, logs within their retention, analytics, and each vendor. Decide what happens to records that must be kept, such as invoices, and to content other people can see: delete, or cut the link to the person.
- **Backups**: say how long a deleted person remains in them and that restoring one does not bring them back into live data.
- **Deleting an account is as easy as creating one.** No dark patterns and no "contact support".
- **Verify the requester** is the person, without collecting more data to do it.
- **There is a legal deadline**, commonly one month. The flow must make it possible to meet.
- On sign-out, clear what the browser holds for the site.

## Retention

Every category of personal data has a period, and something deletes or anonymises it when the period ends. A retention rule nothing enforces is not one: there is a scheduled job, and a test for the job. Anonymising means the person cannot be re-identified from what remains, not that the name column is blank.

## Third parties

**The project answers for every third party it loads.**

- No personal data in an analytics event, an error report, a log line or a URL, beyond what the inventory allows for that destination. Scrub error reports and session recordings of form contents. `.agents/skills/logging/SKILL.md` holds the mechanics.
- A new third-party script or SDK is a decision, asked at intake: what it collects, where it sends it, whether it needs consent first.
- Load a heavy embed (a video, a map, a social widget) behind a click, with a static preview, so it tracks nobody who did not ask for it. Prefer a plain link to a sharing SDK.
- Keep third-party scripts off pages that handle sensitive data: checkout, health, sign-in.
- Do not put a session token or personal data in browser storage that any script on the page can read.
- Each vendor that receives personal data is in the inventory, with the region it processes in. A vendor outside the served region is a transfer the user must know about.

## Proving it

- **The consent test, in a clean browser profile.** Load the site and list the cookies, the storage and the network requests before touching the banner: only strictly necessary ones may be there. Refuse, and list again. Accept, then withdraw, and list again. If the session has a browser skill for inspecting cookies, follow its procedure (`.agents/skills/agent-app-check/SKILL.md`).
- **The erasure test.** An automated test creates a person, gives them data in every place the inventory names, erases them, and asserts nothing remains.
- **The export test** asserts the export holds every inventory field.
- **The retention job** has a test with a record past its period.

The `privacy-review` lens in `.agents/skills/agent-review-lenses/SKILL.md` checks a change against this skill.

## What needs asking

At kickoff: the regions served, the purposes and bases, the retention periods, the consent approach and who writes the notice, which vendors may receive what, whether a consent-management vendor is used, whether children or special categories of data (health, beliefs, biometrics) are involved, and who is told, and how fast, when data leaks. At intake: every new personal-data field, cookie, event, script or vendor.
