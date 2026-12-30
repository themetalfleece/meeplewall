# Home page and username lookup

## Purpose

A first-time visitor learns what Meeplewall does and reaches a collection in one step: their own, by username, or one of the curated collections.

## Behaviour

1. When a visitor opens the home page, the page shows what Meeplewall does, a username field and the curated collections.
2. When a visitor submits a well-formed username, the browser goes to that username's collection page, which passes the bot check before it queues a sync (`collection.md` 10). Until that page shows, the form says it is opening and takes no second submit.
3. When a visitor submits an empty or malformed username, the form says what is wrong next to the field and stays on the page.
4. When the bot check fails after a submit, the collection page says the check failed and offers to verify and try again, and no collection is requested (`collection.md` 11).
5. When the operator lists usernames in the curated collections config, the home page shows each as a link to its collection, in the listed order.
6. When the curated list is empty, the home page shows no curated section.
7. When a visitor reads past the curated collections, the home page says that a BGG profile or collection address opens here once this site's host replaces BGG's (`collection.md`, Rules).

## Rules

- A username is checked for shape only here; whether BGG knows it is decided on the collection page (`collection.md`).
- The bot check loads on a page only when the page asks for a token, and is invisible unless it asks the visitor to act. Its token is required for every request that queues a sync, including the one a submitted username leads to.
- The home page draws a shelf of blank boxes in the shelves' colours. It is decoration: assistive technology skips it, it shows no real game, and it loads no image or script.

## Out of scope

- Search across all of BGG's users or games.
- Showing collections other visitors looked up.

## Assumptions

- The home page is prerendered; the curated list changes with a deploy.

## Decisions

- 2026-12-15. The curated list is kept in config and chosen by the operator, not ranked by views.
- 2026-12-15. Turnstile runs on every page and its token is required to submit a username.
- 2026-12-20. The curated list is a JSON file in the web app, `apps/web/curated-collections.json`, checked when the site builds.
- 2026-12-18. The form only navigates; the collection page spends the token, so the check runs once per submit and a failure shows on the collection page.
- 2026-12-21. The bot check loads on a page only when the page first asks for a token, not on every page, so a page that starts no fetch sends Cloudflare nothing.
- 2026-12-30. The home page tells visitors about the address swap, since nothing else on the site would.

## Proved by

| Criterion | Test                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1         | `apps/web/src/app/page.test.tsx`: "says what Meeplewall does, then shows the username field, the curated collections and the address hint"; in Chromium, `apps/web/e2e/coverage-layout.e2e.ts` (titles in italics): _breaks no word of the home page's heading at ${width} px with text at 200%_                                                                                                                                                                                                  |
| 2         | In Chromium by the visits suite, `apps/web/e2e/coverage-visits.e2e.ts`, run locally against the standalone build (titles in italics, as the proof check reads only unit test files): _goes from a submitted username to that collection's page_; the bot check after it is proved under `collection.md` 10; `apps/web/src/components/UsernameForm/UsernameForm.component.test.tsx`: "draws its button disabled and says so while the collection opens, keeping focus and taking no second submit" |
| 3         | `apps/web/src/components/UsernameForm/UsernameForm.component.test.tsx`: "says what is wrong next to the field for %s username, and stays on the page"; `apps/web/src/components/UsernameForm/UsernameForm.hooks.test.tsx`: "shows an error for a blank name and goes nowhere"                                                                                                                                                                                                                     |
| 4         | In Chromium by the visits suite, `apps/web/e2e/coverage-visits.e2e.ts`, run locally against the standalone build (titles in italics, as the proof check reads only unit test files): _says on the collection's page that a failed bot check failed, offers to verify again, and asks for no sync_; the message itself under `collection.md` 11                                                                                                                                                    |
| 5         | `apps/web/src/components/CuratedCollections/CuratedCollections.component.test.tsx`: "links to each listed collection, in the listed order"; `apps/web/src/lib/collection/curated-collections.test.ts`: "keeps the entries in the listed order"; "is the operator's file, checked as the module loads"; "refuses %s, which the collection page would not read"                                                                                                                                     |
| 6         | `apps/web/src/components/CuratedCollections/CuratedCollections.component.test.tsx`: "renders no section and no heading when the list is empty"; `apps/web/src/lib/collection/curated-collections.test.ts`: "accepts an empty list"                                                                                                                                                                                                                                                                |
| 7         | `apps/web/src/components/BggAddressHint/BggAddressHint.component.test.tsx`: "says to put the site's own host in place of BGG's, and shows it on a profile's address"; `apps/web/src/app/page.test.tsx`: "says what Meeplewall does, then shows the username field, the curated collections and the address hint"; the redirects under `collection.md`                                                                                                                                             |
