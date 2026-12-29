---
name: vendor-umami
description: >-
  Umami, the self-hosted, cookieless page view counter of the web app. Read
  before touching apps/web/src/components/Analytics/, a not-found page's
  RouteNotFoundTracker, the NEXT_PUBLIC_UMAMI_* variables or their build check,
  the compose measurement profile, the Umami image tag, or the privacy text
  about page views; and before adding a custom analytics event. Covers the
  tracker's attributes checked against the pinned version, what a view
  carries, the hostname pin, deploying, hardening and pruning Umami, the local
  stub, and the traps.
---

# Umami

Checked against Umami 3.5.1 (`ghcr.io/umami-software/umami:3.5.1`, released 2026-12-02) on 2026-12-21: the tracker's source `src/tracker/index.ts`, the collect route `src/app/api/send/route.ts`, `src/lib/ip.ts`, `src/lib/detect.ts`, `src/lib/collection-session.ts`, `src/lib/crypto.ts`, `next.config.ts` and `prisma/schema.prisma` at the `v3.5.1` tag on GitHub. Umami's docs site was not read; everything here comes from that source. No vendor skill exists. ADR 0007 chose Umami.

## What we use it for

- **Page views only**, one per route a visitor opens, so `platform.md` 11 can be met and the site's use measured. **No custom event is sent**, and none is owed: the platform spec asks only for views, and the record keeps custom events out of scope. A change that adds one needs a decision first, then a catalogue as the analytics skill describes.
- Not used: Umami's auto-tracking (history hooks, `data-umami-event` click events), `identify` and distinct ids, its error capture (`data-errors`), web vitals (`data-performance`), session replay and heatmaps (`recorder.js`), pixels, links, the client salt.
- Off without configuration: with neither variable the root layout renders no tracker and nothing is sent.

## Where it is called

- **`apps/web/src/components/Analytics/`** is the only code that knows Umami. `Analytics` (rendered at the end of the root layout's `body`, given `siteUrl().hostname`) reads `umamiConfig()` from `env.client.ts` and renders `UmamiScript` and `PageViewTracker`, or nothing. A client component on purpose: the browser reads the config, so the e2e can hand a page the stub's through `globalThis.process`, as the Sentry suite does.
- **`UmamiScript`**: `next/script` with `strategy="afterInteractive"`, `onReady={openPageViewQueue}`.
- **`PageViewTracker.tracking.ts`** is the only caller of `window.umami.track` (read through a type guard, never a cast). `usePageViewTracking` records a view each time `usePathname()` changes; a ref keeps Strict Mode's second effect run from recording the same path again. Each view goes through a queue capped at `MAX_QUEUED_PAGE_VIEWS` (20) until `window.umami` exists, then straight through; `openPageViewQueue` flushes it when the script has loaded. A `track` that throws or rejects loses that view only.
- **`RouteNotFoundTracker`** renders `<span hidden data-route-not-found="">` on both not-found pages (`app/not-found.tsx`, `app/u/[uId]/g/[gId]/not-found.tsx`). A view is sent as `NOT_FOUND_ROUTE` (`/[unmatched]`) when the document holds a mark whose parent is displayed: a page the router has left stays in the document in a hidden `<Activity>` (`display: none` on its content), and its mark must not make the next view a not-found one. A new not-found page mounts it too. In the 16.5.2 build neither not-found page stays in the document after a client navigation away (both checked in the browser), so only the unit suite proves the displayed check; the e2e of a 404's home link guards the outcome if a later Next keeps them.
- **`src/instrumentation.ts`** logs `Page views` with `umami: "on"` or `"off"` at `info` when the server starts. It reads `umamiConfig()` on the server, which is the built value when the build was given one and the runtime environment's otherwise, so a server started with the variables on a build without them logs `on` while its prerendered pages and its browser code load no tracker. Pass them as build args, never only at runtime.

## What a view carries

The tracker's own payload (website id, `hostname`, `screen` as `<width>x<height>`, `language`), with `url`, `referrer` and `title` replaced in the `track(build)` callback:

- `url`: the route's path from `usePathname()`, so never a query or fragment. `/u/<name>` goes as it is, a public BGG name, so a username typed in the form reaches Umami in the collection page's path even before BGG has answered for it. A not-found page sends `/[unmatched]`: a proxy-rewritten 404 (a removed or unknown name, a malformed name or id) and any unmatched address alike.
- `referrer`: on a client navigation, the previous view's `url`; on a page's first view, the browser's referrer, which the tracker strips of its query (`data-exclude-search`), kept only when it is another site's: one from this site comes as a bare path and is dropped, since it may be a not-found page's typed address.
- `title`: always the site's name (`SITE_NAME`), never the document's, which names a collection's user and can follow a not-found page's address, so removing a name never has a title to find.
- Umami's server adds what it reads from the request: the user agent (browser, OS, device), the country, region and city (below), and a session id hashed from the website, IP, user agent and a salt rotated monthly (`SALT_ROTATION` unset). The IP itself is not stored.
- No cookie, no storage: the 3.5.1 tracker writes neither; it only reads `localStorage["umami.disabled"]`, the opt-out Umami documents. It POSTs with `credentials: "omit"`, so no cookie of the stats host goes either. `e2e/page-views.e2e.ts` holds no cookie and no storage key written, and no `Cookie` header on a send.

## The tracker's attributes

Each is read by the 3.5.1 tracker as `data-<name>` on its own `<script>`:

| Attribute             | Value                  | What 3.5.1 does with it                                                                                                                                                                                   |
| --------------------- | ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `data-website-id`     | the UUID               | Required; with none, every send is dropped.                                                                                                                                                               |
| `data-auto-track`     | `"false"`              | No view at load, no `pushState`/`popstate` hooks, no click events. `umami.track` still works.                                                                                                             |
| `data-exclude-search` | `"true"`               | Strips the query from the addresses the tracker reads itself: the referrer here, since `url` is ours.                                                                                                     |
| `data-domains`        | `siteUrl().hostname`   | Sends nothing unless `location.hostname` is in the list, so a copy of the site served from another host counts nothing. Build-time for a prerendered page: the build's `SITE_URL` must be the deployed one. |
| `data-do-not-track`   | `"true"`               | Sends nothing while `navigator.doNotTrack` (or `window.doNotTrack`) is `1` or `yes`. Global Privacy Control is not read.                                                                                    |

The endpoint is `<script's directory>/api/send` (or `data-host-url`); it sends `{ type: "event", payload }` as JSON with `x-umami-website-id` and `x-umami-hostname` headers, so a cross-origin send is preflighted, and Umami answers `Access-Control-Allow-Origin: *` on `/api/*` and on `/script.js` in production. `track(fn)` passes the default payload to `fn` and sends what it returns; `track()` alone sends the default page view, whose `url` is the full `location.href` with the query unless `data-exclude-search` is set.

## Keys and environments

- `NEXT_PUBLIC_UMAMI_SCRIPT_URL` (such as `https://umami.example.com/script.js`) and `NEXT_PUBLIC_UMAMI_WEBSITE_ID` (the website's UUID in Umami's settings): public, inlined at build, Docker build args. Both or neither: `checkBuildEnvironment` fails a build given one alone, a script address that is not http or https, or an id that is not a UUID; `umamiConfig()` treats one alone as none. Turbo hashes them already, as every `NEXT_PUBLIC_*` of a Next app.
- There is no server-side key: the website id is public, and the app never calls Umami's API.
- The e2e servers run with both set empty (`serverEnvironment`), so a page the server renders per request has no tracker whatever the shell holds; a build that inlined them would win over that, so `serve-standalone.ts` refuses one, by the variable's name missing from the browser chunks.

## Deploying, hardening and pruning

For whoever runs an Umami for the site. Where ours runs, and how it is reached, is the user's and stays out of this repository: never write its address here, in a test or in a doc.

**Before a deployed build sets the Umami variables**, four things must hold, since the browser sends the views itself and the privacy page promises a country and 12 months: any visitor's browser can load `/script.js` and post to `/api/send`; the host is proxied by Cloudflare and only Cloudflare can reach it; Cloudflare's "Add visitor location headers" managed transform is off; and the 12-month prune schedule (below) is running. Without the second and third, Umami 3.5.1 stores the region and city as well (below, "Country, not city").

- **Image**: `ghcr.io/umami-software/umami:<exact version>`, never `latest` or a bare major. The 3.x image speaks Postgres; the v2 `postgresql-v2.*` tags are the old line. It migrates its database on start.
- **Database**: its own database (`umami`), its own role that owns only that database, `DATABASE_URL=postgresql://umami:<password>@<host>:5432/umami`.
- **Secrets**: `APP_SECRET` from `openssl rand -hex 32`, kept as a secret, never the compose default.
- **Nothing outbound**: `DISABLE_TELEMETRY=1` and `DISABLE_UPDATES=1`.
- **The client IP behind Cloudflare**: with no `CLIENT_IP_HEADER`, Umami takes the first header present of `true-client-ip`, `cf-connecting-ip`, `x-forwarded-for` (leftmost unless `TRUSTED_PROXIES` is set) and others, so a request that reaches it without Cloudflare can claim any IP. Set `CLIENT_IP_HEADER=cf-connecting-ip` and let only Cloudflare reach the stats host.
- **Country, not city**: 3.5.1 has no setting for it. It reads Cloudflare's `cf-ipcountry`, `cf-region-code` and `cf-ipcity` headers first and, without them, looks the IP up in the bundled GeoLite2-City database. Behind Cloudflare with IP Geolocation on (the default) and the "Add visitor location headers" managed transform off, only `cf-ipcountry` arrives, so it records the country and no region or city; leave `SKIP_LOCATION_HEADERS` unset. A request without Cloudflare's header falls back to the city lookup.
- **Retention and pruning**: 3.5.1 has no retention setting (its "retention" is a report). Keeping 12 months needs a scheduled delete, such as a daily schedule running `psql` on the `umami` database: `delete from website_event where created_at < now() - interval '12 months'`, the same for `event_data` and `session_data`, then `delete from session where not exists (select 1 from website_event where website_event.session_id = session.session_id)`. Run by hand against the compose Umami on 2026-12-22: it deleted a view 13 months old with its session and kept a new one. Until a schedule runs, nothing is pruned.
- **Admin**: the first start creates `admin` / `umami`; change the password at once, add no other user, and keep the dashboard off the public internet, leaving only `/script.js` and `/api/send` open. Turn on two-factor, which needs `TWO_FACTOR_ENCRYPTION_KEY`.
- **Sessions**: `SALT_ROTATION=daily` is suggested: a visitor's views then join into one session for a day at most, not a month (the default, unset). The user's to choose.
- **Removal on request**: `docs/ops/removal.md` has a second block for the `umami` database, deleting the views whose path or referrer is the name's collection or a game in it, then the sessions left with none. Run by hand against the compose Umami on 2026-12-22.
- **Bots**: Umami drops a send whose user agent `isbot` matches (a headless Chromium's included) unless `DISABLE_BOT_CHECK` is set; leave it unset.

## Test mode

- **No Umami runs in the tests.** `e2e/umami-stub.ts` stands in: it serves a tracker at `/script.js` that builds the 3.5.1 payload, calls `track(build)` as the real one does and POSTs to its own `/api/send`, answering CORS as Umami does. Umami's own checks (Do Not Track, `data-domains`, bots) are not copied; they are Umami's, read from its source above. `e2e/page-views.e2e.ts` hands each page the stub's address and a website id of its own through `globalThis.process`, and checks: one view each for `/`, a game and a collection opened with a query, and a client navigation into the collection's pane, each the path alone; the tracker's attributes, `data-domains` the host of the page's canonical; the service worker controlling the page and passing the tracker's requests; no cookie or storage written; a removed username and an unmatched address both sent as `/[unmatched]` without naming either; the home page reached from a 404's link counted as `/`; a collection's address for a game it lacks sent only as the game page the proxy redirects to, so no pane not-found renders for it; and with no configuration no tracker or send requested.
- `e2e/clean-profile.e2e.ts` hands a clean profile both the stub's tracker and the stub Sentry DSN, opens `/`, a game, a collection and a not-found page, and holds that no cookie is set, nothing is stored but the offline copy and the box views' too-slow memos, and every request goes to the site or the tracker's host.
- `PageViewTracker.tracking.test.tsx` drives the hook with a stand-in `window.umami`: one view per path, Strict Mode, no query, the not-found mark from React and from the server's HTML alone, a hidden left not-found page not counting, the constant title, the queue and its cap, the first view's referrer, a throwing tracker. `Analytics.component.test.tsx`: no script without both variables, and the attributes.
- **The compose Umami** (`docker compose --profile measurement up -d --wait umami`, on `http://localhost:3001`, its `umami` database created in the compose Postgres by `umami-db-init`) is for a person to watch real counts: sign in, add a website for `localhost`, start the web app with `NEXT_PUBLIC_UMAMI_SCRIPT_URL=http://localhost:3001/script.js` and the id, then open `/`, a game and a collection and read the dashboard. Checked once, on 2026-12-22, with the web image: 3.5.1 recorded one view each for `/`, a game, a collection and a collection's game, the path alone with no query, setting no cookie and storing nothing in the browser. Umami drops a headless browser as a bot, so a script needs an ordinary user agent.

## Failure

Umami down, or its script blocked: the tracker never loads, the queue holds at most 20 views and drops the rest, and nothing else on the page changes. A send that fails is swallowed by the tracker. Nothing is retried.

## Data

Per view: the path (a public BGG username in a collection's), the previous path or another site's referrer without its query, the site's name as the title, screen size, language, user agent, country, and the session hash of IP and user agent. No cookie, no device identifier, no IP stored. All of it stays in our own Umami. `SECURITY_MODEL.md` records it, and the privacy page names Umami, each of these, the 12 months and Do Not Track (`app/privacy/page.tsx`): a change to what a view carries changes both.

## Limits and cost

Self-hosted, so no per-event bill: the cost is the Postgres rows, one `website_event` per view. The tracker is about 9.4 KB, 4.3 KB gzipped (3.5.1's source minified with esbuild here, not the image's own build), fetched once a page is interactive; with the Sentry browser SDK's 24.8 KB gzipped (fetched only with a DSN) and Turnstile on a page that starts a fetch, the site stays far under the 200 KB third-party budget.

## Traps

- **`Analytics` renders its `<Suspense>` with or without configuration.** A boundary only when configured gives a browser handed the stub's configuration another tree than the server's, so React rebuilds the root on the client (error 418) and the suite tests a page no visitor gets. `page-views.e2e.ts` fails on any hydration error, except the proxy-rewritten 404 of a removed name, which fails to hydrate without Umami too.
- **`PageViewTracker` stays inside its `<Suspense>`.** It reads `usePathname()`, and outside a Suspense boundary in the root layout a build given the Umami variables fails to prerender (`/g/[gId]`), while a build without them passes, since `Analytics` then renders nothing: the e2e build never has them. Build once with both set after touching `Analytics`.
- **A not-found view must read the document, not React.** On a first load, React hydrates the root layout, and runs the view's effect, before the not-found page's client code has loaded, so a mark set from a not-found page's effect arrives too late and the view names the typed address (`e2e/page-views.e2e.ts` fails that way). The hidden `data-route-not-found` element is in the server's HTML, so it is there in time.
- **A not-found page that a page calls `notFound()` for under a `<Suspense>`** commits after its shell, so its view can go out with the real path. The proxy answers every not-found it can decide (a removed, unknown or malformed name, a malformed id, an unknown game) as a rewrite to the root not-found before the page renders, and the paths that reach a page are canonical, so the path sent then is one the proxy let through. One rare case still sends a real path: a name blocked or marked not found between the proxy's check and `CollectionSection`'s own read of it, whose `notFound()` then commits after the shell, so `/u/<name>` can go out as a first view. Removing the name deletes it with the rest (`docs/ops/removal.md`).
- **`data-domains` on a prerendered page is the build's `SITE_URL`'s host.** `/` is prerendered, so a build given another `SITE_URL` than the deployed one counts nothing on `/`.
- **The real tracker treats `track(object)` as the whole payload**, with none of its defaults; pass a function to keep them.
