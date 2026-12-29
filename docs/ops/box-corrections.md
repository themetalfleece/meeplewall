# Correcting a game's box by hand

Each game stores its package shape and its box size with where each came from (`box.md` 11):

- `package_shape` is `box`, `rect-tin`, `round-tin`, `tube`, `foil-bag` or `pouch`, from BGG's "Containers:" families (`package_shape_source = 'bgg'`).
- `box_width_mm`, `box_height_mm` and `box_depth_mm` are the median of BGG's editions (`box_size_source = 'measured'`) or an estimate from the game's categories and weight (`'estimated'`).

A game stored before these columns existed holds no families and no shape (`package_shape` is null) until a sync fetches it again, which happens once its data is over 30 days old, so it draws as a box even when BGG files it as a tin, a tube or a bag. The size recompute fills only its size and size source. To fetch one sooner, mark its data stale (`update bgg_games set updated_at = now() - interval '31 days' where id = <bgg id>;`) and refresh a collection that holds it.

A value whose source is `'manual'` is never changed again by a sync or by the estimate recompute: `upsertGame` and the recompute both check the source in the same statement that writes. There is no admin page; a correction is an `UPDATE` with `psql` against the production database, then a revalidation of the game's page.

A release older than the one that added these sources writes BGG's size over a hand-set one and leaves the source `'manual'`, so the wrong size then stays. Before rolling back past it, note the time and every size correction (`select id, box_width_mm, box_height_mm, box_depth_mm from bgg_games where box_size_source = 'manual'`), and apply the corrections again after rolling forward. The older release also writes sizes without their source, so a game it fetched may hold a size that its stored source does not describe. After rolling forward, mark every game it wrote stale (`update bgg_games set updated_at = now() - interval '31 days' where updated_at >= '<rollback time>' and box_size_source is distinct from 'manual';`): the next sync of a collection holding each one fetches it again and stores its size, source and shape together. Do not force a full recompute instead, since it would replace such a measured size with the estimate.

The sync worker migrates before it takes the sync lock, so while a deploy overlaps the old release, that release runs under the new checks. It can still round a tiny edition side to 0 mm, which fails that `thing` batch until it exits; graphile-worker retries the job under the new release. Deploy the sync worker before the image processor (README, "Running it yourself") to keep the overlap short.

Find the game's BGG id in its BoardGameGeek URL (`boardgamegeek.com/boardgame/<id>/...`) or in Meeplewall's (`/g/<id>-<slug>`).

## Setting the shape

Set the id, the shape and its params, and paste the block. Use `''` for no params.

```sql
\set bgg_id 63268
\set shape 'round-tin'
\set params '{"diameter": 130, "height": 45}'
update bgg_games
set package_shape = :'shape',
    package_shape_params = nullif(:'params', '')::jsonb,
    package_shape_source = 'manual'
where id = :bgg_id
returning id, name, package_shape, package_shape_params, package_shape_source;
```

What each shape takes in `params`, all optional unless marked. Millimetres for lengths, fractions for the rest:

| Shape       | Params                                                                                                                                                             |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `box`       | `{"hangTab": {"url": "<tab artwork>", "heightFraction": 0.2}}` for a retail hang tab, its height a fraction of the box's                                           |
| `rect-tin`  | `{"cornerRadius": 0.155}`, a fraction of the shorter front edge, at most 0.5; the renderer's default without it                                                    |
| `round-tin` | `{"diameter": 130, "height": 45}`; without them, the diameter is the longest stored side and the height the shortest, since the tin lies with its lid to the front |
| `tube`      | `{"diameter": 90, "height": 150}`; without them, the diameter is the shorter side of the stored footprint (width by depth) and the height the longest stored side  |
| `foil-bag`  | none                                                                                                                                                               |
| `pouch`     | required: `{"cutout": "<silhouette artwork URL>", "outline": {"aspect": 1.8, "points": [[0.1, 0.0], [0.9, 0.0], [1.0, 1.0], [0.0, 1.0]]}}`                         |

Every artwork URL in params (a pouch's `cutout`, a hang tab's `url`) must point at our own storage, never at BGG: both views load it with `crossOrigin="anonymous"`, so an image BGG serves fails in each. A tube or round tin whose `diameter` and `height` are set by hand needs its size source set to `'manual'` too (the size block below), or the page still says its size is estimated. A pouch cannot be drawn without its cutout artwork and outline: the outline's points are fractions of the cutout image from its top left, at least three, and `aspect` is its width over its height, from 0.1 to 10. A hang tab's `heightFraction` is above 0 and at most 1. Params that do not match the schema in `packages/db/src/schema/package-shape.ts` read as none, so check the row the block returns. A misspelt shape or source fails the update.

## Setting the size

The front stands upright: the width is its shorter edge, the height its longer one, and the depth the thickness, front to back, all in millimetres. Each side must be above zero, or the update fails.

```sql
\set bgg_id 63268
\set width_mm 130
\set height_mm 130
\set depth_mm 50
update bgg_games
set box_width_mm = :width_mm,
    box_height_mm = :height_mm,
    box_depth_mm = :depth_mm,
    box_size_source = 'manual'
where id = :bgg_id
returning id, name, box_width_mm, box_height_mm, box_depth_mm, box_size_source;
```

## Handing it back to BGG

To drop a correction, give both back to BGG, clear the size and mark the game's data stale, and queue the size recompute, in one transaction. The recompute gives the game the estimate for its categories and weight, marked estimated, and re-renders its page; when the web does not answer it retries the re-render for about 29 minutes, and again at the sync worker's next start. It runs after the jobs queued ahead of it, since the queue takes the more urgent priorities first and then the oldest. Until then the page keeps the hand-set shape and size. The next sync that reaches the game fetches it again, since its data is stale, and rewrites the shape, and the size too when an edition lists dimensions. A stored game is fetched again only by a sync of a collection that holds it: to force one, open a collection that holds the game and press "Refresh from BGG".

```sql
\set bgg_id 63268
begin;
update bgg_games
set package_shape_source = 'bgg',
    box_width_mm = null,
    box_height_mm = null,
    box_depth_mm = null,
    box_size_source = null,
    updated_at = now() - interval '31 days'
where id = :bgg_id
returning id, name, package_shape_source, box_size_source;
select graphile_worker.add_job(
  identifier => 'recompute-box-sizes',
  payload => '{}'::json,
  max_attempts => 8,
  job_key => 'recompute-box-sizes',
  priority => 10,
  job_key_mode => 'preserve_run_at'
);
commit;
```

The `add_job` arguments are the ones the sync worker queues the recompute with (`packages/collection-sync/src/box-size/recompute-box-sizes.ts`), so a recompute already waiting is merged with this one and keeps its run time: one the sync worker queued on start is due a minute after it took its lock.

`packages/collection-sync/src/box-size/box-corrections.test.ts` runs these three blocks against a test database, so a schema change that breaks one fails the tests.

## Revalidating the page

The game page is cached for a day. Expire it with the route the workers call after they store a game, from a host that reaches the web app, with the secret from its environment:

```sh
curl --fail -X POST "$WEB_INTERNAL_URL/api/internal/revalidate" \
  -H "authorization: Bearer $INTERNAL_REVALIDATE_SECRET" \
  -H "content-type: application/json" \
  -d '{"bggGameId": 63268}'
```

It answers `{"revalidated":true}`, and the next visit renders the corrected box. Open the game's page and check that it changed: params that fail the schema read as none on the page while the row looks fine, so the row the update returns is not proof on its own. This step has not been run against a running web app; the route's own test, `apps/web/src/app/api/internal/revalidate/route.test.ts`, covers the request shape.
