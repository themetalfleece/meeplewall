# packages/boardgamegeek

`@meeplewall/boardgamegeek`: typed clients for BGG's XMLAPI2 `thing` (games and expansions, with editions, stats and relations), `collection` (base games, then expansions) and `user` (a username's spelling, nothing else) endpoints, the box-size cross-check that turns a game's editions into one box in centimetres. Framework-agnostic.

The endpoints, their quirks, the rate limit, what is blocked and the box-size method are in `.agents/skills/boardgamegeek/SKILL.md`. Read it before changing anything here.

## Rules

- **Never read `process.env` in the library.** Everything arrives as an argument, validated with Zod. `apps/sync-worker` reads `BGG_USER_AGENT` and `BGG_API_TOKEN`. This package has no env file (`env-config`, "Only apps have env files").
- **One `PoliteHttpClient` per process.** `createPoliteHttpClient({ userAgent, requestsPerSecond })` builds it; `createBggThingClient`, `createBggCollectionClient` and `createBggUserClient`, each `({ http, token })`, share it, since BGG limits the token, not the endpoint. It carries the `User-Agent`, the throttle and the 429/503 backoff.
- **Every response goes through a Zod schema** beside its parser, in `thing.ts`, `collection.ts` and `user.ts`. Each transforms the payload into the public camelCase shape, and the inferred types are the exported types. List only the fields we use.
- **`fetchThings` never fails a batch for one bad item.** A malformed item comes back in `rejected` with its id, for the caller to log; an item of another type, read from the top-level items only, in `others`; an unknown id is simply missing.

## Tests

`thing.test.ts` and the box tests replay `src/fixtures/thing-*.xml`, real `thing` answers trimmed by deleting whole elements only, with every description replaced by invented text of the same shape (but `thing-others.xml`, an accessory written in the documented shape), through a `vi.spyOn(globalThis, 'fetch')` stub. `legacy-boxes.json` holds the boxes the app before this one computed, called the legacy report; the box test asserts each fixture game against it, and a game that moved is listed, with the reason, in its expected-delta table. `collection.test.ts` replays `collection.xml` and `collection-expansions.xml`, the second a real `subtype=boardgameexpansion` answer trimmed by deleting whole items. **Never commit a publisher's prose or art**: replace a new recording's descriptions the same way. `user.xml` is invented: a real answer is personal data, never recorded.

The live XMLAPI2 suites need `BGG_API_TOKEN`, so they live in the app that owns it: `apps/sync-worker/src/bgg-*.e2e.test.ts`, run only by that app's `pnpm test:live`.

`pnpm --filter @meeplewall/sync-worker dev-fetch <bggId>` prints a game parsed by `thing` and its cross-checked box.
