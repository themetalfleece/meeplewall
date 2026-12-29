# apps/web

The Next.js 16 App Router site, thin over `packages/*`. Read `.agents/skills/nextjs/` before changing a route, cache or config.

## How the routes render

- **Cache Components and Partial Prefetching are on.** No `export const revalidate`: a cached read is `'use cache'` plus `cacheLife` and `cacheTag`, and anything request-time sits in `<Suspense>` after `await connection()`.
- **Game reads are cached** a day in `src/lib/game/games.ts`, tagged `game:<id>`; relations also per linked game. `POST /api/internal/revalidate` expires the tag when a sync, the size recompute or a new cover changes the game.
- **Collections are cached by a fingerprint of their rows** (`readStoredCollection`), so any write shows at once. `collection-state.ts` orders them, in the browser on `/u/`.
- **A waiting page follows a stream** (`liveResponse`, `useStatusPoll`), else polls (`server-reads` skill).
- **The web app never calls BGG, and a render never queues.** `SyncWatcher` (a stale copy, `POST /api/sync/[uId]`) and `GameFetch` (a missing game) get a Turnstile token, ask, wait, and `router.refresh()` or `router.replace()` as games land. Every queuing route uses `src/lib/sync/visitor-start.ts`.
- **A request-time `notFound()` answers 200**: the shell is out. So redirects, 404s and a collection's 503 go in `src/proxy.ts`; it tells a game page its read (`game-read-header.ts`).

## Rules

- **Only `src/lib/config/env.ts` reads `process.env`** (client code: `env.client.ts`). `.env.example` lists every variable of `.env.local`. `SITE_URL` is needed at build too, since `/` is prerendered.
- **Pages call `src/lib` loaders, never `/api/...`.** Logic that is not Next-specific goes in a package.
- **`src/lib/sync/sync-status.ts` is client code.** `SyncWatcher` parses its schema, so it never imports a server package (see the `nextjs` skill).
- **Params arrive encoded.** Parse them with `parseUsername` and `parseGameId`; build links with `routes`, whose entries are all functions, fixed paths too.
- **The 3D box never gets a BGG URL** (no CORS): only the processed cover, `public/placeholder-cover.png` for up to 2 minutes, or the title card.
- **`GameBoxViewer` renders the flat box on the server and swaps in 3D in the same square**, so nothing shifts (renderer skill, "The web viewer").
- **Social images use BGG's original JPEG or PNG.** Their renderer cannot read WebP. `next/og` and the reads are imported inside the image function.
- **Postgres migrations are not run here.** Both workers apply them at startup, or run `pnpm --filter @meeplewall/sync-worker migrate`.

## Running it

- `pnpm --filter "@meeplewall/web..." build` builds the packages and the app. `pnpm --filter @meeplewall/web dev` serves it.
- `pnpm --filter @meeplewall/web start` runs `.next/standalone/apps/web/server.js`. Copy `public` and `.next/static` beside it first, as `apps/web/Dockerfile` does.
- Docker: `apps/web/Dockerfile`, from the root; build args `SITE_URL`, `NEXT_PUBLIC_TURNSTILE_SITE_KEY`.

## Tests

Vitest, beside each file: the testing skill's "Structure".
