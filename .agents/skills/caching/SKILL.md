---
name: caching
description: >-
  Whether to cache a read, in which layer, for how long, and what clears it.
  Read before adding a cached function, a cache tag, a Cache-Control header, a
  CDN rule, a client query cache or Redis, before writing a mutation that
  changes something cached, and when a page shows old data. Covers the order of
  layers, keys, lifetimes, invalidation, a rush on an expired entry, and running
  several instances.
---

# Caching

A cache trades freshness for speed, and every entry needs an answer to "who clears this, and when". A cache without that answer is a bug that shows up later as old data.

Framework names below were checked against Next.js 16.4 with Cache Components. Read the installed docs before relying on one (`.agents/skills/nextjs/SKILL.md`).

## Make the read fast first

Do not cache to hide a slow query. The first visitor, and everyone after each expiry, still pays for it. Fix the query (`.agents/skills/database/SKILL.md`, its `query-performance` rule), then cache if it is still worth it: the same answer is asked for often, by many people, and may be a little old.

**Never cached:** what decides access, a balance or a stock count that a write is checked against, and anything read inside the transaction that changes it. The server checks again at the write whatever the page showed.

## Pick the layer

Take the first that fits. Each one down is more to run and harder to clear.

| Layer                                | Use it for                                                              | Shared by                 | Cleared by                                 |
| ------------------------------------ | ----------------------------------------------------------------------- | ------------------------- | ------------------------------------------ |
| One request (`cache()` from React)   | The same read from several components                                   | One render                | Itself, when the request ends              |
| Static output                        | A page that changes with a deploy                                       | Everyone                  | A deploy, or its tag                       |
| The framework's cache (`use cache`)  | Public entity pages, lists, slow-moving upstream data                   | Everyone, on one instance | Its tag, its lifetime, a deploy            |
| A shared store (`use cache: remote`) | The same, when several instances must agree or an upstream limits calls | Every instance            | The same                                   |
| The CDN                              | Files with a hash in their name, images, public responses               | Everyone, in every region | A new URL, or a purge call                 |
| The browser's query cache            | Interactive state that is refetched as the person works                 | One tab                   | The mutation that changed it, or a refetch |

**A store you run yourself, such as Redis, is a structural decision** and goes through `.agents/skills/system-design/SKILL.md`. It needs a number the layers above it cannot meet. A lookup is a network trip, so it gains nothing over a query that already takes a few milliseconds, and nothing when almost every key is asked for once.

Once there is one: every key has an expiry, the store has a memory limit and an eviction policy, each call has a short timeout, and **an error or a timeout is a miss, never a failed request**. Check that the database survives the store being empty.

## Keys

- **The key holds everything the answer depends on**: the entity, the locale, the page, the filters, a version of the stored shape. `use cache` builds it from the arguments and captured variables.
- **An answer that depends on who asks does not go in a shared layer** (`.agents/skills/security/SKILL.md`, its `data-exposure` rule). Cache the public part and read the personal part per request. When only a group matters, such as the language, key on the group.
- **A visitor must not be able to mint keys without end.** `?max-price=0.01`, `0.02`, `0.03` each miss, each run the query, and push real entries out. Normalise first: sort the parameters, drop unknown ones, round to the steps the interface offers, cap the page number. Leave free-text search uncached.

## Lifetimes

**Write down how old the answer may be, in product terms, then set the lifetime from it.** "A price may be a minute old" is a decision for the user (`.agents/skills/agent-intake/SKILL.md`), not a default.

- **Every entry has a lifetime, even one that is cleared by tag.** It is what repairs a clear that never arrived.
- **A lifetime ends at the next known change.** A page that says "Register" until 19:00 cannot be good for an hour at 18:50.
- **A failure is held for about a second, a success for its full time.** Set the lifetime once per branch, after the outcome is known: the docs allow one `cacheLife` call per run. How a failed read crosses the boundary is in `.agents/skills/server-reads/SKILL.md`.
- **"Not found" is an answer too.** A cached 404 outlives the publish unless publishing clears it.
- **Nested caches add up**: a CDN's five minutes over the framework's five can show data ten minutes old.

## Clearing

- **Tag an entry with every entity it shows**, through one helper that builds the tag names. A list tags each row on the page, and a page that prints an organizer's name carries the organizer's tag. One `cacheTag` call takes 128 tags of up to 256 characters and drops the rest with a warning.
- **Clear after the commit, never before it.** A read between the two stores the old row again.
- **Every write that changes what a cached page shows clears it**: the job, the admin tool, the webhook and the cascade, not only the form. List the writers when you add the entry. A change of who may see something counts most: hiding, unpublishing and deleting must clear the page and every list it is on.
- **The clear survives a retry.** When the write committed but the clear did not run, the retry finds nothing to change. Clear on "already done" as well.
- **Do not clear what did not change.** A registration that alters nothing on the cached page only throws the page away for everyone.
- **In Next.js:** `updateTag` in a Server Action, so the author sees the change at once. In a route handler, `revalidateTag(tag, { expire: 0 })` for the same effect, or `"max"` to serve the old answer while the new one loads. A page already open keeps what it has until `router.refresh()`.
- **Where many writers touch the rows, a fingerprint can replace the clear.** Put a digest of the ids and `xmin` of every row the entry shows, from every table it reads, in the key. Any write then makes a new key, a hand-run SQL fix included, for one small query per read. The newest `updated_at` with a count is weaker: it misses a write that does not set the column, and one that commits late with an earlier time.

## A rush on an expired entry

When a popular entry expires, every request misses together and runs the same slow read.

- Serve the old answer while one request refreshes it, wherever slightly old is allowed.
- Let concurrent misses share one load. In a store you run, the first takes a short lock and the rest wait briefly or take the old value.
- Spread the lifetimes of entries written together by a random tenth, so they do not all expire in one second.
- After a deploy the cache is empty, since the build is part of the key. The database must carry that minute.

## Several instances

**By default the framework's cache lives in each instance's memory.** Clearing a tag on one leaves the others stale until their lifetime ends, and on serverless the entries rarely outlive a request. With more than one instance, configure a shared cache handler that also shares cleared tags (`cacheHandlers`, its `refreshTags`), or accept the lifetime as the real limit and say so in the spec.

## At the CDN

- Files whose name holds a hash are `public, max-age=31536000, immutable`. A replaced file gets a new name.
- For a public response, `s-maxage` sets the CDN's time and `max-age` the browser's. Keep the browser's short: nothing can purge it.
- A response that differs per person is `private, no-store`. One that differs by a cookie or a header is not cached at the CDN, unless its key includes that value.
- Something that must disappear when asked, such as a removed photo, needs a purge call in the same job, or a lifetime as short as the promise.

## Prove it

- A test writes, then reads what the next visitor gets. Each writer in the list has one.
- Test against the production build: development caches differently.
- For a hot entry, log or count hits and misses. A cache that is rarely hit is removed.
