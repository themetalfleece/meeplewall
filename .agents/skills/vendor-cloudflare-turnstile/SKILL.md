---
name: vendor-cloudflare-turnstile
description: >-
  Cloudflare Turnstile, the invisible bot check that gates every sync and game
  fetch a visitor starts. Read before touching apps/web/src/lib/security/turnstile.ts,
  client-ip.ts, visitor-start.ts or sync-start.ts, the Turnstile component or its token hook, a route that needs a
  token, the Turnstile env vars, or the keys; and before trying a sync in a
  browser, since a blocked script counts as a failed check. Covers the test keys
  and their traps, what siteverify checks, how failure maps to the page, and what
  the visitor's browser and IP send to Cloudflare.
---

# Cloudflare Turnstile

Checked against Cloudflare's Turnstile docs (developers.cloudflare.com/turnstile) on 2026-12-18. Cloudflare's own `turnstile-spin` skill (github.com/cloudflare/skills) is a setup wizard that runs scripts and Wrangler; it was read and not forked. Its Next.js guidance agrees with what is here.

## What we use it for

- **One managed widget, `appearance: "interaction-only"`, `execution: "execute"`.** Most visitors see nothing; a doubtful one gets a click challenge.
- **A token is spent on each request that can queue BGG work**: `POST /api/sync/[uId]` (action `sync`), `POST /api/refresh/[uId]` (action `refresh`) and `POST /api/game-fetch/[gId]` (action `game`). A token for one action is refused by the others. Pages, the status GETs and the view beacon need none: the stored copy always renders without one (`collection.md` 12).
- Not used: pre-clearance, `cdata`, Cloudflare's Pages plugin, the widget management API.

## Where it is called

- **Browser**: `TurnstileProvider` in `apps/web/src/components/Turnstile/`, mounted by `Providers` on every page. It hands out `useTurnstileToken()`, whose getter renders a one-off widget per call, runs it, removes it, and resolves with a fresh token. The getter's first call adds `api.js?render=explicit` as an async script (`loadTurnstileScript` in `Turnstile.data.ts`), so a page that never asks for a token never loads it; calling the hook alone loads nothing (ADR 0012). Not `next/script`: it caches a failed load by its URL, so a retry would never load again. A load that fails, or times out, is dropped with its script, and the next call adds it afresh, which is what "Verify and try again" relies on. The 10-second load timeout counts from that first call, so it covers the download. A page that asks for a token on its own (a waiting game page, a collection whose visit starts a sync) calls `preloadTurnstileScript()` in its render, so its HTML hints the script in. Focus moves to a shown challenge only when it has nowhere to stay or is on a button, as after a press (`isChallengeFocusDue`), never out of a field, and scrolls no further than it takes to show it. Nothing else touches `window.turnstile`.
- **Where a challenge shows**: in the `BotCheck` whose `actions` name the one asked for (`SyncWatcher`, `GameFetch`), so put one right under a new control that asks for a token. With none rendered, it shows in the provider's own region at the page's end (`placeFor`). The place is picked before the widget renders, since moving an iframe in the page reloads it. A place that leaves the page takes its widget along, which then never calls back, so the request is asked again in what is left, where a challenge takes no focus. The challenge's words stay until the widget is removed, not until Cloudflare's `after-interactive-callback`, which can come while its box still shows.
- **Server**: `verifyTurnstileToken` in `apps/web/src/lib/security/turnstile.ts`, server-only. Only `startForVisitor` (`src/lib/sync/visitor-start.ts`) calls it, before any queue write; the sync routes reach it through `startSyncForVisitor` (`src/lib/sync/sync-start.ts`), the game fetch route directly. Siteverify is never called from the browser.

## Keys and environments

- `NEXT_PUBLIC_TURNSTILE_SITE_KEY`: public, inlined at build, so a deployed image takes it as a Docker build arg. Unset, it is Cloudflare's always-pass test key `1x00000000000000000000AA`, but only for a build that is not deployed (a `SITE_URL` on a loopback host or under `.invalid`), which is why `SITE_URL=https://ci.invalid pnpm build` needs nothing new. A production build of any other `SITE_URL` without it fails: `checkBuildEnvironment` in `env.ts`, called from `next.config.ts`. This is the one default `env-config` allows.
- `TURNSTILE_SECRET_KEY`: server-only. Local use takes Cloudflare's test secrets from `.env.example`; a deployed site refuses every token under one (`unavailable`, logged once per request): `1x0000000000000000000000000000000AA` passes, `2x0000000000000000000000000000000AA` fails, `3x0000000000000000000000000000000AA` answers `timeout-or-duplicate`.
- `IP_HASH_SECRET`: server-only, 32 characters or more, the HMAC key of the IP hash.
- Production: the operator's own widget.

## Siteverify

`POST https://challenges.cloudflare.com/turnstile/v0/siteverify`, form-encoded `secret`, `response`, `remoteip`. A 5-second deadline (a timer, so it covers the body too). The verdict:

- `verified`: `success`, the `action` the route expects, and on a deployed site the `hostname` of `SITE_URL`.
- `failed` (403 `verify_failed`): no token, an empty or overlong one (over 2048 characters), `success: false` with a visitor's error code, or a wrong action or hostname. Also a request to a deployed site with no `CF-Connecting-IP`, before siteverify is asked.
- `unavailable` (503 `verify_unavailable`, logged): a test secret on a deployed site, before siteverify is asked; a timeout, a network error, a non-2xx answer, or `missing-input-secret`, `invalid-input-secret`, `internal-error`. It fails closed: nothing is queued.

## Traps

- **"Production" means deployed** (`isDeployed` in `apps/web/src/lib/config/env.ts`): a production build whose `SITE_URL` is neither a loopback host nor under the reserved `.invalid` TLD, so the gate's `https://ci.invalid` build is not deployed. A standalone build run on this machine has `NODE_ENV=production` but no Cloudflare in front to set `CF-Connecting-IP`, so keying on `NODE_ENV` alone refused every local sync.
- **Test secrets answer hostname `example.com` and no `action`.** `verifyTurnstileTokenWith` skips both checks under the three published test secrets on a site that is not deployed, or every local check would fail. A deployed site refuses them, since the always-pass one would leave it with no bot check.
- **Test secrets accept only the dummy token** (`XXXX.DUMMY.TOKEN.XXXX`) a test site key yields, and a real secret rejects it.
- **A token is single use and lives 300 seconds.** Ask for one per request, just before sending it; never cache one.
- **`error-callback` must return true**, or the widget also throws. With `retry: "never"`, an error goes straight to the page as a failed check.
- **A script that never loads counts as a failed check** (decision record, "Turnstile details"): an ad blocker, Cloudflare down, or a test browser that blocks other hosts, as the app inspector's does. The page then says the check did not pass and offers "Verify and try again"; in such a browser no sync can start.
- **A script given up on is moved to another document, not only removed.** A removed `<script>` still runs when its bytes arrive, beside the one the next try loads; one adopted by another document never does (`loadTurnstileScript`'s `abandon`, checked in Chromium).
- **The challenge needs a visible host.** The widget host is never `display: none`; the region around it is unnamed, and so no landmark, until a challenge shows, when it gets its heading and focus. Until then it is out of the flow (`position: absolute`), so it adds no gap.
- **Cloudflare's box is 300 by 65 px whatever its container**, so its region gives up its inline padding on the narrowest phones rather than widen the page.

## Data sent to Cloudflare

The visitor's browser loads Cloudflare's script on a page that asks for a token, which collects browser signals; the server sends the token and the visitor's IP (`remoteip`) with each sync or game fetch start. Meeplewall stores neither. `SECURITY_MODEL.md`'s Personal data table records both, with Cloudflare's processing region not yet confirmed; the privacy page names them.

## Crawlers

`POST /api/view/[uId]`, the beacon that keeps a collection from retention, ignores a request whose User-Agent announces a crawler or a headless browser (`isCrawler` in `apps/web/src/lib/seo/crawlers.ts`: googlebot, bingbot, a `bot` word ending, crawler, spider, headless), so a crawler that runs JavaScript keeps nothing alive (`sync.md` decision). It answers 204 either way. A crawler that hides its User-Agent still counts; the regex is a filter, not a check.

## Limits and cost

Turnstile is free for this use. Siteverify has no published rate limit we approach: one call per start request, and the caps behind it bound those.
