---
name: nextjs
description: >-
  The project runs a Next.js version with breaking changes against most training
  data. Read before writing any Next.js code: App Router files, route handlers,
  server components, caching, redirects, metadata, OG images, instrumentation or
  config. Says where to find the docs for the exact installed version and lists
  the traps that have already cost build failures.
upstream: vercel/next.js
---

# Next.js here

## This is not the Next.js you know

The installed version has breaking changes. APIs, conventions and file structure may all differ from your training data.

**Read the relevant guide in `node_modules/next/dist/docs/` before writing any code.** Those are the docs for the exact version installed, which is what makes them better than anything published or remembered. Heed deprecation notices.

The folders inside it move between minor versions, so find a page by name (`find node_modules/next/dist/docs -name "<page>.md"`), not by a remembered path. For libraries that ship no docs inside their package, see `.agents/skills/find-docs/SKILL.md`.

**Keep `agentRules: false` in `next.config.ts`.** Without it, `next dev` appends its own agent-rules block to the app's `AGENTS.md` (`apps/web/AGENTS.md` in a monorepo) whenever it detects a coding agent, leaving that file modified after every dev-server run. The section above already says what the block says.

**Keep `experimental.agentUpgrade: false` in `next.config.ts` too.** Since Next 16.5 it defaults to `"security"`, and `next dev` then writes a separate "Next.js upgrade reminders" block into the same `AGENTS.md`, which `agentRules: false` does not stop. `false` turns the reminders off and removes the block (`node_modules/next/dist/docs/app/guides/ai-agents/index.md`).

**Every page and route handler is described in `docs/system-map/descriptions/routes.ts`**, which the system map shows (`system-map`).

## Where Next-tied helpers live

**A generic helper tied to Next goes in the framework-helpers package, under `packages/react/src/next/` (`@scope/react/next/*`), even when it imports nothing from `next`.** Code that only makes sense against Next's shapes (the `string | string[]` query params a page receives, a catch-all route handler's context, a route handler's response, page `Metadata`) is framework code, so it stays out of the framework-free core package, which is lint-banned from React and Next alike. A single app without packages keeps them in one `lib/next/` directory under the same rule.

Before writing one, check the catalogue in `.agents/skills/shared-libraries/SKILL.md`. The helpers this skill refers to, which a project that lacks them should build there:

- `next/searchParams`: reads the first value of a `string | string[] | undefined` query param.
- `next/http`: a same-origin (CSRF) check for route handlers.
- `next/routeHandler`: reads the joined segments of a catch-all `[...route]` context, and builds a `no-store` JSON response.
- `next/metadata`: builds a page's `Metadata` from title, description and canonical URL (see "Metadata").
- `next/pageRedirect`: ends a page render with a real redirect from a `{ href, permanent }` decision (see "Redirects").
- `next/build`: reports whether the code is running in `next build`'s prerender, so nothing else reads `NEXT_PHASE`.
- `next/serverLog`: installs the server log sink, handles `onRequestError`, and classifies Next's own error lines (see "Server logs").

## Traps that have already broken builds

**Never statically import `react-dom/server` in a React Server Component.** It fails the build. OG and social-image code must use a dynamic import.

**A social-image generator that needs a feature's server reads imports them inside the function.** A file-convention image route such as `app/opengraph-image.tsx` usually imports one shared social-image module statically, and that module imports each feature's generator. A top-level import of a feature's server reads there puts those reads in the module graph of every OG route. Import them with `await import(...)` inside the generator that uses them.

**Turbopack bundles `postcss.config.mts` before running it.** `import.meta.dirname` is undefined there, which fails every CSS file with `The "path" argument must be of type string`. Its `import.meta.url` is wrong too, so never read a file by path from it. Import the data as a module instead, as the UI package's exported PostCSS config does with its breakpoint constants. The app's config applies to every stylesheet the app bundles, workspace packages included.

**A throw inside `use cache` fails build-time prerendering.** Swallow build-time errors _inside_ the cached function. A caller-side `try`/`catch` runs too late, because the throw happens while the cache entry is being produced.

**Route contracts are checked only by `.next/types/validator.ts`, and only where `next typegen`, `next dev` or `next build` has written it.** A plain `tsc` on a fresh checkout skips it, so the app's `typecheck` script runs `next typegen` first. `next typegen` loads `next.config.ts` as a production build, so it runs any required-variable check the config makes. When the route types do not depend on such a variable, the script pins it inline, which beats `.env.local`. The validator checks layouts and route handlers, so a handler whose context types `params` as a plain object fails. It does not check a page's props: they are typed `{ params: Promise<...> } & any`, which is `any`.

**Keep `crossOrigin: "anonymous"` in `next.config.ts`.** Without it, an error thrown inside a chunk served from another origin (a CDN) is opaque to the page, a `"Script error."` with no stack, in the console and in any error a component logs through `logError` to Sentry. The app sets no global error handler: the browser reports only what it logs.

## Settings to keep in `next.config.ts`

Each option has a page of its own name in the `next-config-js` folder of the installed docs. Read the page before changing one of these.

**Set `deploymentId` from a per-build id whenever more than one build can serve the same user**, which is every rolling deploy and every setup with several replicas. Pass the commit SHA as a build arg (here `GIT_COMMIT_SHA`, parsed by `deploymentIdFrom` in `apps/web/src/lib/config/env.ts`, which fails the build on a character Next refuses) and assign it in the config. Next's own `NEXT_DEPLOYMENT_ID`, when set, wins over the config. `NextConfig` takes no `undefined` for `deploymentId` under `exactOptionalPropertyTypes`, so the config assigns it after the literal only when the arg is set. Next then tags each static asset request with `?dpl=<id>` and stamps RSC and Server Action requests with an `x-deployment-id` header. A client on an older build that reaches a newer replica, or the reverse, is detected as a mismatch and recovers with a full page reload, instead of applying a foreign RSC payload or failing on a chunk that no longer exists. The value is baked in at build, so the runtime needs no variable.

**Send `Strict-Transport-Security` only when `NODE_ENV === "production"`.** Local dev over trusted HTTPS on a custom hostname would make the browser store HSTS for the full `max-age` and keep enforcing it after the local CA is removed. The other security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, and a `Content-Security-Policy` with no script source) go on every route in every mode, from one function that `headers()` returns for `/:path*`: here `securityHeaders` in `apps/web/src/lib/security/security-headers.ts`. Set `poweredByHeader: false` beside them. `headers()` is evaluated at build, so `next build` decides HSTS, and its headers reach the proxy's own answers too (a `NextResponse.redirect`, a rewrite to the 404, a `new Response` 503), checked on the standalone build in Next 16.5.2, so the proxy sets none itself. Never add a script source or a nonce: a nonce makes every page dynamic and ends the static shells (`SECURITY_MODEL.md`).

**In a monorepo, point `outputFileTracingRoot` and `turbopack.root` at the workspace root, and list every source-only workspace package in `transpilePackages`.** Next traces a standalone build from the app directory by default, so files outside it are left out of the output unless the tracing root is raised. Turbopack does not resolve files outside its root. `transpilePackages` is what compiles a workspace package that exports TypeScript source with no build step, so a new package the app imports is added to the list in the same change.

**List the hostnames dev is opened from in `allowedDevOrigins`.** Next's dev server blocks cross-origin requests to dev-only assets and endpoints from any hostname other than `localhost`, its subdomains and the one it was started with. A local HTTPS proxy hostname, or a phone on the LAN, needs an entry. Entries are hostnames without scheme or port; `*` stands for exactly one label, so the bare hostname and `*.<hostname>` are two entries.

**Next leaves the tab with no title while a navigation waits for its data**: it takes the last page's `<title>` away as the skeleton shows, and the next one streams in with the page. `TabTitle` (`apps/web/src/components/TabTitle/`) shows one of its own until then, never touching React's. Next's route announcer reads the title in the commit that changes the page, before the new title has streamed in, so between two pages of one route it names the page left. `TabTitle` silences it (`silenceRouterAnnouncer`) and announces each page's own title once it has come. `coverage-accessibility.e2e.ts` proves both.

**After a `history.pushState` or `replaceState`, the router's next request can end in a full page load.** The write changes the router's address but not the search it last rendered, which it keeps in `history.state`; it sees the answer for the new search as a mismatch, and loads the page in full after two in a row. So a client-side address change goes through `held.renderedSearch.write` (`apps/web/src/lib/navigation/rendered-search.ts`), and the page's wrapped `fetch` asks for the search the router rendered. The router's own `popstate` listener runs before the app's, whatever the phase, so what a listener would record is read again when the request is sent. An answer from another build makes the router load `response.url` in full, so the wrapper has it name the address the visitor is at. Every request sent through `HeldNavigations` gets both; `quick-actions.e2e.ts` proves them.

**A route's own `error.tsx` does not catch that route's code failing to load**: the error page is itself client code the router fetches after the prefetch, so a connection lost in between reaches the error page above. A route shown inside a layout that must survive it has its `page` and `error` modules imported by that layout, which puts their client code in the layout's chunks (`app/u/[uId]/layout.tsx`).

**Extend `htmlLimitedBots`, never restate it.** Setting it replaces Next's default list of crawlers that get metadata in the first `<head>`, and that list has no AI crawler and not Googlebot. `apps/web/src/lib/seo/html-limited-bots.ts` builds the regex from Next's own `HTML_LIMITED_BOT_UA_RE` (`next/dist/shared/lib/router/utils/html-bots`) plus the ones it names (`HEAD_READERS`), so a Next upgrade keeps the default half current; `next.config.ts` passes it to Next, and the proxy reads the same one to answer these crawlers its 503 when a game page's read fails. If that internal path moves, the build fails; find the new one rather than pasting the list. Every matched request waits for metadata before streaming, so add a bot only when it reads the first `<head>` alone. Googlebot is there against Next's advice: it runs scripts, but Google's docs accept a canonical only in the `<head>`, and streamed metadata stays in the body after rendering.

## Redirects and not-found answers

**Redirect from the top of the page, above any `<Suspense>`.** A `redirect()`, `permanentRedirect()` or `notFound()` thrown inside a Suspense boundary arrives as an HTTP 200, with a meta refresh or the not-found UI streamed inside it. Thrown before the first boundary while the route prerenders, it is a real 307, 308 or 404, and Next caches it with the route.

**Under Cache Components, a check at request time answers 200 wherever the page throws.** Reading the request or uncached data happens after the prerendered shell has gone out, even an empty one, and that fixed the status (the installed docs' `loading.md`, "Status codes"). Next adds a `noindex` tag to a streamed not-found answer itself, so the page's metadata sets no `robots` there. When the status matters, decide it in `proxy.ts`, which answers before any render.

Under Cache Components a page may only `await params` that early when the route has `generateStaticParams`. It may never read `searchParams` there: even on a branch that only runs for a non-prerendered param, it fails at request time with "uncached or runtime data during prerendering" and a 500. So a page-level redirect cannot carry the query string.

Keep the decision apart from the throw. The page computes a `PageRedirect` (`{ href, permanent }`) or `null` with a pure function that tests can call, and passes it to one `next/pageRedirect` helper that calls `permanentRedirect` or `redirect` for a value and returns for `null`.

**Do not reach for `proxy.ts` (Next 16's middleware) for a redirect or 404 the prerender can decide.** It is for the ones only the request can. Next's proxy layer costs time on every request it is matched on (about 0.3 ms at p50 and 1 ms at p99 on a cached page, measured on one app with interleaved runs of one build), its `config.matcher` must be a literal shared by every environment, and its redirects are recomputed per request instead of cached.

**`next.config.ts` cannot import workspace packages.** Next loads it without resolving workspace TypeScript, so importing `@scope/core` or a feature fails the build with `Cannot find module '../../packages/core/src/...'`. A redirect that depends on app data does not belong in its `redirects()`.

## Metadata

**`export const alt` on an image route is one string for every param.** An alt that reads the route params needs `generateImageMetadata({ params })`, which moves the image to `.../opengraph-image-<hash>/<id>` and cannot share a file with `generateStaticParams`: with both exported, the page's `og:image` tag points at the suffixed URL while the image is served without it, and the tag's URL 404s. Where the images are generated at build time, keep the static `alt`.

**Build a page's metadata with one `next/metadata` helper, never a hand-written Open Graph and Twitter block.** The helper takes title, description and canonical URL and mirrors them into both cards, so the three cannot drift: `og:url` is the canonical, and the Open Graph card restates the site name and type, since a page's `openGraph` replaces the layout's whole object. It sets no `robots`: Next merges metadata per own key, so an explicit `robots: undefined` would erase the layout's robots instead of inheriting them, and a caller that needs `noindex` adds it to the result. The root layout is the exception, since it sets the site-wide fields. Here the helper is `pageMetadata` in `apps/web/src/lib/next/metadata.ts`, as the app has no framework-helpers package, and every game and collection page's metadata goes through it, except the game page's waiting metadata, which has no canonical and drops the images.

**Leave `images` out of a page's `openGraph` and `twitter` to keep the route's `opengraph-image` file.** Next adds a file-convention image to each card whose page metadata has no `images` key, and copies the Open Graph images into a Twitter card that has none, so one `opengraph-image` file gives both `og:image` and `twitter:image` and no `twitter-image` file is needed. An explicit `images: []` in both cards is how a page drops its route's image and the layout's, as the game page's waiting metadata does. `apps/web/e2e/social-metadata.e2e.ts` reads the tags from the standalone server's `<head>`.

In `app/layout.tsx`, always set `metadataBase`, derived from the site URL variable (`NEXT_PUBLIC_SITE_URL`). It is required and has no fallback. Social metadata resolution depends on it.

**`next dev` ignores `metadataBase` for file-convention OG images.** In development Next resolves `og:image` and `twitter:image` against `http://localhost:$PORT`, so behind a local reverse proxy the tag names the internal port rather than the site URL. `og:url` still follows `metadataBase`. Test a link unfurl against a production build on a public URL; locally, fetch the `og:image` URL directly.

## Navigation keeps pages mounted

**With Cache Components on, the router hides a page it leaves instead of unmounting it** (React `<Activity>`, up to three routes; the installed docs' `preserving-ui-state.md`). Its DOM, state and refs stay, its effects are cleaned up, and they run again when it shows, on Back and Forward too.

- An effect that means "the person arrived" (a focus, a scroll, a page view) also runs on a return. Tell the two apart, or accept the repeat on purpose.
- Two pages' DOM can be in the document at once. Build an element id from the entity it names, reach elements through refs and not `document.querySelector`, and do not expect a marker or script tag a page rendered to leave with it.
- **A page that renders nothing never scrolls to its top.** The router scrolls to what the changed page itself draws, so where a layout draws everything, the page needs a sizeless element at the document's top (`app/u/[uId]/page.tsx`). Without it a link opens the route as far down as the page before.
- A menu or dialog left open is still open on return. Close it in a `useLayoutEffect` cleanup.

## Server components and reads

Reads, Suspense around them, and waits that poll are in `.agents/skills/server-reads/SKILL.md`. A Server Component never fetches the app's own `/api/...` URL.

## Server startup and process state

**Never hold request data in a module-level variable on the server.** Module scope there is memory shared by every request the process serves, and renders overlap. A variable one request writes, such as the current user, is read by another request's render: a race at best, one user's data in another's response at worst. Pass request data down as props or arguments, or read it again through the request-scoped cache. Module scope is for immutable config, for caches built to be shared and keyed accordingly, and for singletons that hold nothing about a request.

**Keep a process-wide singleton on `globalThis`, not in module scope.** That covers a connection pool, a registry of error translators, a log sink. Next evaluates a shared module once per server layer (instrumentation, route handlers, pages), so a module-level instance exists several times, and the one warmed in `register()` is not the one a route uses. Store it under a `Symbol.for("<package>/<name>")` key, which every copy of the module shares. The same split is why `instanceof` fails across layers (`.agents/skills/logging/SKILL.md`).

**Next holds every request until `register()` in `instrumentation.ts` resolves**, readiness and liveness probes included. Await there only what must be ready before traffic, bound it in time, and never let it reject: a rejection takes down a server whose other routes would have worked. Readying the app database is the worked case, in `.agents/skills/database/SKILL.md`.

`register()` does not run in `next build`'s prerender workers, so it is not a place to set config (`.agents/skills/env-config/SKILL.md`).

## Server logs

How and when to log, levels and the sink are in `.agents/skills/logging/SKILL.md`. Three traps are Next's own:

**Next logs a forged or stale request as an error.** Server Action ids from scanners or older deployments, unparsable form bodies and image optimiser URLs that are not images all arrive as `⨯` errors. In an app that defines no Server Actions, every `Failed to find Server Action` is a scanner. Keep one function in `next/serverLog` that maps a known list of these messages to a warning level, and add to that list rather than silencing the console.

**Every function in `instrumentation.ts` that holds a Node-only `import()` needs its own literal `process.env.NEXT_RUNTIME !== "nodejs"` check.** Next builds the file for Edge too and inlines that literal, so a guarded `import()` drops out of the Edge bundle. A check in the caller does not cover a helper: Turbopack still traces the helper's import. The result is "A Node.js API is used ... not supported in the Edge Runtime" build warnings, with the Node-only module in the Edge bundle.

**`onRequestError` is the only record of which path failed.** Next's own `⨯` line has the stack but no request. Log one line of your own from `onRequestError` with the request URL and the route path. Both lines carry the error's `digest`, which is what joins them. **In this project the line leaves the URL out**, since it can hold a username: `logRequestError` writes the route's shape and method, and `maskConsoleErrors` keeps a failed query's bound values out of the line Next prints itself (both in `apps/web/src/lib/errors/logger.ts`, set up in `instrumentation.ts`).

## Client data fetching

Use `@tanstack/react-query` (`useQuery`) for all client-side data fetching. Never hand-roll `useEffect` plus `setInterval`.

Thread its `signal` into every fetch ("Every request is cancellable and bounded" in `.agents/skills/shared-libraries/SKILL.md`).
