---
name: boardgamegeek
description: >-
  What BoardGameGeek actually serves and how packages/boardgamegeek talks to it.
  Read before calling BGG, adding an XMLAPI2 schema field, touching
  the rate limit or backoff, fetching games over XMLAPI2 thing or a user's
  collection, reading families, changing the box-size cross-check, or touching the BGG attribution, the site
  footer or the about and privacy pages. Lists the open endpoints, their quirks,
  what is blocked, and what BGG's API terms require.
---

# BoardGameGeek

Facts as of October 2026. Re-probe before trusting one that matters: BGG changes these without notice.

## Terms of use

Our XMLAPI2 token comes under BGG's [XML API Terms of Use](https://boardgamegeek.com/wiki/page/XML_API_Terms_of_Use). What they require:

- **Non-commercial only.** Ads, payments or a donation link would make Meeplewall commercial and need BGG's commercial licence first.
- **Credit BGG and show the Powered by BGG logo**, linked to BGG, on every public page. `SiteFooter` in the `apps/web` root layout carries it with the non-affiliation notice, so never drop it from a route. The logo is BGG's official file, unaltered: `powered-by-bgg.svg` (colour) on a light page and `powered-by-bgg-reversed.svg` on a dark page, one shown by the scheme. The originals are in [BGG's asset folder](https://drive.google.com/drive/folders/1k3VgEIpNEY59iTVnpTibt31JcO0rEaSw).
- **Do not modify BGG's data**, and never use it to train an AI model.
- **Do not load BGG's servers.** Cache aggressively and keep the request rate low.
- **Only XMLAPI2 is licensed.** BGG's policy treats its private site APIs, `api.geekdo.com` included, as unlicensed for third-party use. Meeplewall read game data from `api.geekdo.com` until `docs/adr/0003-xmlapi2-only.md` retired it; never call it again.

The `/about` and `/privacy` pages in `apps/web` say what we fetch from BGG and what we store. Change them in the same change as either.

## Quirks

- **Numbers arrive as strings, and `0` or `""` means unknown.** The schemas map those to `null`.
- **Version dimensions are contributor-entered with no unit.** Some editions are in inches, some in centimetres. A version whose largest side is at most 15 is read as inches, up to 50 as centimetres, and over that as millimetres: whole numbers as they are, others as millimetres BGG divided by 2.54. One no game box could have in any of them counts as having no dimensions.

## What is blocked

- **XMLAPI2 needs a registered application.** `/xmlapi2/*` answers 401 with `WWW-Authenticate: Bearer realm="xml api"` without its bearer token. We hold one, `BGG_API_TOKEN`, and use XMLAPI2 for the collection, for game data (`thing`) and for how BGG spells a username (`user`).
- **The `boardgamegeek.com` HTML pages sit behind Cloudflare Turnstile.** A scripted client, headless Chromium included, gets 403 or a challenge.

## XMLAPI2 collection

`createBggCollectionClient`'s `fetchCollection` makes two requests with `Authorization: Bearer <token>`, one after the other through the shared throttle: base games with `https://boardgamegeek.com/xmlapi2/collection?username=<name>&subtype=boardgame&excludesubtype=boardgameexpansion&stats=1`, then expansions with `...&subtype=boardgameexpansion&stats=1`. It returns both in one list, base games first, one entry per game. Whether an entry is an expansion is decided later by its `thing` type, not by the request that listed it.

- **202 means BGG is still building the collection.** The client throws `BggStillBuildingError` rather than waiting; the sync's collection job re-enqueues itself 5 seconds out, rising to 60 (`collectionBuildingRetrySeconds`), and gives up 30 minutes after the first request (`packages/collection-sync`). Either of the two requests can answer 202. BGG starts on a half only once asked for it, so when the base games answer 202 the client also asks for the expansions, on every such ask in case an earlier one was lost, and ignores that answer. TomVasel's collection was not ready after two minutes (2026-12-29). 429 and 503 are still retried inside the client, up to five attempts.
- **An unknown user is a 200**, with `<errors><error><message>Invalid username specified</message></error></errors>`. The client returns `null`, without the expansion request when the first answer says so. A failure of either request fails the whole fetch, except the early ask for expansions.
- **`subtype=boardgame` alone lists expansions too**, since BGG files them under board games, so its answer cannot tell the two apart. The first request excludes them with `excludesubtype` and the second asks for them alone; each entry of the second carries `subtype="boardgameexpansion"`, and the recorded answer holds wishlisted and pre-ordered expansions as well as owned ones.
- **The user's rating is `<stats><rating value>`**, `N/A` until rated. It needs `stats=1`.
- **The collection holds wishlist, pre-ordered, for-trade and previously owned games too.** The client reads every `<status>` flag and keeps any entry with one set. It drops rated-only entries, which have none.
- **A game appears once per copy**, each with its own `collid` and flags. The client merges them into one item per game, OR-ing the flags.
- **`wishlistpriority` is 1 (must have) to 5 (don't buy this)**, read only when `wishlist="1"`.

The parser and its fixture follow BGG's documented XML. Re-check them against a live answer whenever `apps/sync-worker/src/bgg-collection.e2e.test.ts` runs (`pnpm --filter @meeplewall/sync-worker test:live`, with a token).

## Rate limit

**XMLAPI2 gets one request at a time, seconds apart.** Never burst BGG, and never run requests in parallel. A probe or a live suite waits about five seconds between calls, and the worker's throttle stays at or below one request every 2 seconds.

The worker builds one `PoliteHttpClient` at 0.5 requests a second (one every 2 seconds) and hands it to the collection, `thing` and `user` clients, since BGG limits the token, not the endpoint. `dev-fetch` uses the same pace. The live suites in `apps/sync-worker` run only through its `pnpm test:live`, never in `pnpm test`, one file at a time, and each pauses 5 seconds before its first request.

On 429 or 503 every client but `user`, which sends one request, retries (`PoliteHttpClient`) up to five attempts, waiting one second and doubling each time, or the `Retry-After` seconds when BGG sends them, capped at 30 seconds. Each request has a 30-second deadline (`AbortSignal.timeout`, body included); a missed one is retried the same way, and the last throws `BggTimeoutError`, which fails a sync as BGG unavailable. Any other non-2xx status throws `BggHttpError` at once.

## XMLAPI2 `thing`, probed 2026-12-16

- **At most 20 ids a request.** A 21st makes BGG answer 400 with the plain text `Cannot load more than 20 items`.
- **`versions=1` nests each version as an `<item type="boardgameversion">`** inside the game's item, with `<width>`, `<length>`, `<depth>` and `<weight>` in inches and pounds. `0` means unknown. A popular game has about a hundred versions, so a 20-id batch with versions can pass a megabyte.
- **Ranks:** `<rank type="subtype" name="boardgame" value>` is the board game rank; `Not Ranked` means none. Expansions are not ranked.
- **`<poll-summary name="suggested_numplayers">`** carries `<result name="bestwith" value="Best with 2–4 players">`, BGG's own wording, beside the full `suggested_numplayers` poll.
- **Relation links are directional through `inbound="true"`.** On a base game, `boardgameexpansion` links without `inbound` are its expansions. On an expansion, `boardgameexpansion` links with `inbound="true"` are its base games, and there can be several. On a game, `boardgameimplementation` with `inbound="true"` names the game it reimplements; without, a game that reimplements it. `boardgameintegration` has no direction. `boardgamecompilation` with `inbound="true"` names a game the item contains.
- **Promos:** of four owned promo expansions, all four had _Promo_ in the name and two had a `Promotional: ...` family.
- **Collection with `subtype=boardgameexpansion`** answers 202 with a "try again later" message while BGG builds it, then 200 on a retry seconds later.

## XMLAPI2 `user`

`createBggUserClient({ http, token })`'s `fetchSpelling({ username })` calls `https://boardgamegeek.com/xmlapi2/user?name=<name>` with the bearer token. BGG matches the name whatever its case and answers its own spelling in the root element's `name` (one live request, 2026-12-22). A collection answer carries no spelling, so a sync asks this once per user (`bgg_users.username_confirmed`).

- **The answer holds personal data we have no use for**: first and last name, state, country, avatar and accounts on other services. The parser drops every attribute but `name`, so none of it is stored, logged or quoted in an error. Never record a real answer: `user.xml` is written by hand with invented values.
- **Best effort.** One request, no retry on a 429, a 503 or a timeout: the sync goes on with the stored spelling and the next one asks again.
- **A name that differs in more than case is refused** (null), as is an answer without one. How BGG answers an unknown name is unconfirmed, and it does not matter: the collection request finds an unknown user first.

## XMLAPI2 `thing` client

`createBggThingClient({ http, token })` calls `https://boardgamegeek.com/xmlapi2/thing?id=<ids>&versions=1&stats=1` with `Authorization: Bearer <token>`. `fetchThings({ bggIds })` asks for at most 20 ids a request, one batch at a time, and returns `{ things, rejected, others }`.

- **An unknown id is simply missing** from the answer. A batch of only unknown ids is an `<items>` with no children.
- **An id of another kind of thing comes back in `others`** with its id and BGG's type, such as `boardgameaccessory`: the request names no `type`, so `thing` answers accessories and other types too. It is not a fault and is never in `rejected`. Only the answer's top-level items are read for it, since the `boardgameversion` items nested in `<versions>` are a game's editions. The `thing-others.xml` fixture is written in the documented shape, not recorded; `apps/sync-worker/src/bgg-thing.e2e.test.ts` checks it live, and until it has run with a token, how BGG answers another type is unconfirmed.
- **One malformed item does not fail its batch.** It comes back in `rejected` with its id when that is readable; the sync logs it, keeps the game's stored row if it has one, and drops the game if not. An edition the schema cannot read is skipped, and its game kept.
- **BGG escapes some entities twice.** A name arrives as `Don&amp;#039;t`, so after the XML parse it still reads `Don&#039;t`. The client decodes HTML entities in names, link values and the best-with text.
- **Parse tag text as strings** (`parseTagValue: false`), or a description of digits alone becomes a number. `isArray` sees attributes too, and `name` is both an element and an attribute, so it checks `isAttribute`.
- **An edition's name is `<canonicalname>` then `<name>` in brackets**, such as "Codenames XXL (German edition 2026)". The box check finds size words and Greek titles in the printed title, so the bare `<name>` ("German edition") would lose them.
- **`bestPlayerCounts`** are the counts whose Best votes beat both Recommended and Not Recommended; "N+" counts are ignored, no votes is null. BGG's own `bestwith` text can disagree (it says "Best with 3 players" on a 2/2/0 split), so the page shows the text and the counts are for other math. The whole poll is kept raw.
- **Relation kinds** come from `inbound`: `expansion_for` and `has_expansion`, `reimplements` and `reimplemented_by`, and `integrates_with`. Compilation and accessory links are skipped.
- **`families`** are the `boardgamefamily` links as `{ id, name }`, in BGG's order. A "Containers:" family naming a tin, tube, bag or pouch sets the stored package shape (`packages/collection-sync/src/box-size/package-shape.ts`). A live request for 20 games on 2026-12-22 returned `Containers: Tin/Metal Box`, `Tubes`, `Drawstring Bag`, `Zippered Pouch`, `Round Boxes` and `Unique Shape`. A round tin carries both the tin and the round family (Spot it!, 63268); a round box alone may be cardboard. The fixture's "Containers: Tins" (id 900001) is invented.

## Box size

`crossCheckBoxSize({ versions, title })` normalises every version with dimensions to centimetres, then narrows them to the owned copy:

1. A title naming a size variant (Mini, XXL, Travel, Big Box, Deluxe and so on) uses the editions with that word in their name.
2. Otherwise a Greek title uses the Greek editions: a name in Greek script, or one naming Kaissa, Desyllas or Greek.
3. Otherwise it drops size-variant editions to get the standard box.

It keeps the versions whose longest side is within 20% of the median, takes the median of each side, and scores `agreement` from the spread of the longest side. It returns `null` when no version has dimensions; the caller (`toGameInput` in `packages/collection-sync`) then stores a size estimated from the game's categories and weight, marked `estimated`. An edition with a side that rounds to 0 at a tenth of a centimetre (a contributor's 0.01) counts as having no dimensions, so it never gives a zero side, which the database refuses.

XMLAPI2 documents its dimensions in inches and sends no unit, but the guess between inches, centimetres and millimetres stays: contributors still type centimetres into some editions (the probe found "Codenames XXL (German edition 2026)" at 19.1 by 27.5 by 6.5). Against the legacy report (`packages/boardgamegeek/src/fixtures/legacy-boxes.json`, the boxes an earlier app of this project computed), XMLAPI2's editions reproduce every fixture box but Codenames, whose median depth moves from 5.0 to 5.1 cm because `thing` lists all its editions where that app read only the first 50.
