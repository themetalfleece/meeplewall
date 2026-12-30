# Meeplewall: product specs

These files say what Meeplewall is meant to do. `.agents/skills/specs/SKILL.md` says how they are kept. Each criterion is marked built or not built under "Proved by" until a test names it.

## The product in one page

Meeplewall turns a BoardGameGeek collection into a wall of 3D game boxes. A visitor types any BGG username and sees that person's games as boxes with real proportions, sorted and filtered as they like, and opens any game to turn its box and read its credits. It is for board gamers who want to show off or browse a collection, and for visitors from a shared link.

It is not a collection manager: nothing is edited here, and BGG stays the source of truth. It has no accounts, no lending, no shop and no money of any kind, because BGG's data licence is non-commercial.

## People and roles

- **Visitor.** Anyone, signed in to nothing. Looks up a username, browses collections and games, shares links.
- **Collection owner.** A BGG user whose collection someone looked up. They do nothing here; they can ask, with a message from their BGG account, to have their collection removed.
- **Operator.** The person who runs the site: curates the home page list, handles removal requests, reads errors. Works through config, scripts and the database, not a screen.

## Stack and structural decisions

- Hosting: one server running each app's image, production and local only ([ADR 0001](../adr/0001-one-server.md)).
- Store and queue: Postgres 19 only ([0002](../adr/0002-postgres-store-and-queue.md)); every BGG request, image job and schedule through graphile-worker on that Postgres ([0011](../adr/0011-bgg-request-queue.md)).
- BGG: XMLAPI2 only ([0003](../adr/0003-xmlapi2-only.md)); one sync worker ([0004](../adr/0004-single-sync-worker.md)).
- Waiting pages: server-sent events over Postgres `NOTIFY`, and collections cached until a row changes ([0014](../adr/0014-live-updates-and-cached-collections.md)).
- Covers: Cloudflare R2 ([0005](../adr/0005-covers-on-r2.md)).
- Abuse protection: Cloudflare Turnstile, loaded on a page when it first asks for a token, its token gating every sync and game fetch, and Postgres limits ([0006](../adr/0006-abuse-protection.md), amended by [0012](../adr/0012-game-fetch-caps-and-lazy-turnstile.md); `vendor-cloudflare-turnstile` skill).
- Analytics and errors: Umami, Sentry ([0007](../adr/0007-umami-and-sentry.md)); Sentry's skill is `.agents/skills/vendor-sentry/`, its shared scrub `@meeplewall/error-report`; Umami's is `.agents/skills/vendor-umami/`.
- Accounts: none ([0008](../adr/0008-no-accounts.md)). Backups: the operator's ([0013](../adr/0013-database-backups.md)).
- Tooling: Node 26, pnpm 12, TypeScript 7, Biome, turbo ([0010](../adr/0010-tooling.md)).
- Languages: English only, locale-aware formats. No feature flags.

## Standards every feature meets

- **Accessibility:** WCAG 2.2 AA, except a field's placeholder, held to 3:1 since the field's label says what to type. Every 3D view has a 2D equivalent with the same content.
- **Browsers:** the last two versions of Chrome, Firefox and Safari. Narrowest viewport 320 px.
- **Schemes:** dark and light, following the system.
- **Motion:** with reduced motion asked for, nothing turns or drifts by itself.
- **Indexing:** game pages and collections with at least one game are indexable; everything else is `noindex`. AI crawlers may fetch the site.
- **Speed:** interactive in under 2.5 s on desktop, Lighthouse performance of at least 90, textures at most 1024 px in WebP (`docs/PLAN.md`).
- **Attribution:** every page carries the Powered by BGG credit.

## Areas

| Area                            | File            | Status       |
| ------------------------------- | --------------- | ------------ |
| Home page and username lookup   | `home.md`       | partly built |
| A collection and its views      | `collection.md` | partly built |
| A game page                     | `game.md`       | partly built |
| The 3D box                      | `box.md`        | partly built |
| Fetching from BGG and freshness | `sync.md`       | partly built |
| Site-wide: SEO, PWA, legal      | `platform.md`   | partly built |

## Glossary

- **Collection:** every game a BGG user has any status on, minus rated-only entries.
- **Shelf:** one status in a collection: owned, preordered, wishlist, want to buy, want to play, want in trade, for trade, previously owned. A visitor chooses one or more shelves; owned is chosen by default.
- **Game:** a BGG board game or expansion, by its BGG id. Each has a game page.
- **Base game:** a game that is not an expansion. Only base games are boxes in a collection's views.
- **Expansion:** a game BGG marks as expanding one or more base games. In a collection it is listed under its base games, never drawn as a box of its own.
- **Promo:** an expansion whose name says _promo_, since BGG's own promotional mark is missing from some, grouped apart in a base game's expansion list.
- **Related game:** a game BGG links as reimplemented, reimplementing or integrating with another.
- **Context entry:** a base game the user has that is on none of the chosen shelves, shown because one of its expansions is. It is marked with the shelves it is not on.
- **Box:** the 3D object drawn for a game, whatever its package shape.
- **Package shape:** box, tin, tube, bag or pouch.
- **Sync:** one fetch of a collection from BGG and the game data it needs.
- **Rail:** a collection's controls: a check per shelf with its count, the search, the sort and the filters. It sits beside the view on a wide screen and above it on a phone.
- **View:** how a collection is drawn: the column, the grid or the spine view. Each draws flat covers or title cards until the 3D boxes take over.
- **View picker:** the row of links beside a view that switches it; the pick, the column included, is written to the address and kept on the device for the next collection. An address that names no view shows the device's.
- **Title card:** a game's name and year on its shelf's colour, drawn where a box has no cover worth showing.
- **Expansion count:** the button under a spine that opens the list of that base game's expansions in the spine view.
- **Column:** the 3D view of boxes floating in one vertical column.
- **Grid:** the view of boxes facing front in rows.
- **Spine view:** the 3D view of boxes turned to their spines, packed side by side like books. `docs/PLAN.md` calls it the shelf view; it is renamed so it never collides with a shelf.
- **Curated collections:** the usernames the operator lists on the home page.
