---
name: seo
description: >-
  Read before adding or changing a public page or route, its metadata or Open
  Graph tags, its URL, a redirect, a sitemap or robots file, structured data,
  or anything about how search engines and AI answer engines (SEO, GEO,
  llms.txt, AI crawlers) see the site, and at intake when a task adds anything
  reachable without signing in. Covers which pages are indexable, the per-page
  checklist, what a crawler that runs no JavaScript receives, and what is the
  user's decision.
upstream: addyosmani/web-quality-skills
---

# SEO and answer-engine visibility

A feature that adds a public page is not finished until a crawler can find it, read it and describe it correctly. The reverse holds too: a page that should stay private must say so.

The crawler classes and the audit step are adapted from Addy Osmani's web-quality skills (see `.agents/skill-lock.json`). The rest is ours.

Search and crawler behaviour is documented by the engines themselves and changes often. A claim here about what Google or an AI vendor does is a pointer to check their current documentation, not a fact to rely on unread.

Framework APIs for metadata, sitemaps and robots change between releases. Read the installed docs before using one (`.agents/skills/nextjs/SKILL.md`).

## First decide whether the page is indexable

Every route is one of three kinds. The project's spec says which (`.agents/skills/specs/SKILL.md`), and for a new route it is an intake question.

- **Public and indexable.** Marketing pages, docs, public listings, public profiles. Everything below applies.
- **Public and not indexable.** Search results, thin utility pages, previews. `noindex`.
- **Private.** Anything behind sign-in or holding one user's data. `noindex`, out of the sitemap, and never the only protection: access control is `.agents/skills/security/SKILL.md`.

Lists make variants of themselves, and each kind has its own answer:

- **A paginated page is indexable.** Page 2 holds items page 1 does not, so it has its own URL and its own canonical, never page 1's, and a plain link to the next page.
- **A sort order or filter of the same list is not.** Give it `noindex`, or a canonical to the unfiltered list. Not both: `noindex` takes the page out of search, and a canonical asks for its signals to be merged. Use the canonical when the variant shows the same items.

**Never combine `noindex` with a robots-file disallow for the same URL.** A crawler that may not fetch the page never reads its `noindex`, and the URL can stay indexed from links alone.

Non-production deployments are `noindex` as a whole, set from the environment, so a preview URL never outranks the real site.

## Every indexable page

- **A unique title and description**, generated from the page's own content for dynamic routes. The title says what the page is before it says the brand.
- **One canonical URL**, absolute, built from the configured site origin and never from the request's host. Trailing slashes, tracking parameters and variants that show the same content all point to it. A page number is a page of its own. Set the metadata base once at the root, since relative metadata URLs depend on it.
- **No duplicates and no disagreement.** One title, one canonical, one robots directive, and an Open Graph URL equal to the canonical. Metadata objects merge shallowly between a layout and a page: a page that sets one Open Graph field replaces the layout's whole Open Graph object, so restate what it needs.
- **In the sitemap**, with a last-modified date that changes only when the content does. When no stored date does that, leave the date out: never the build time, the request time or a date other writes also touch. A dynamic sitemap reads the same data source the pages do. When it cannot read it, it answers 503 with `Retry-After`, never a 200 with an empty or partial list. Split into a sitemap index before a file reaches the protocol's limits of 50,000 URLs or 50 MB uncompressed.
- **Reachable by a plain link** from another indexable page. A page reachable only through a search box or a click handler is not discovered.
- **The right status.** A missing record gives the framework's not-found result, never a normal page that says "not found". A real 404 needs the check to run before the response starts. Under Cache Components that means while the route prerenders: a `notFound()` at request time answers 200, wherever in the page it is thrown, with a `noindex` tag Next adds itself. That keeps the page out of search, so do not add a `robots` value of your own for that case. Where the status itself matters, make the request-time 404 or redirect in `proxy.ts` (`.agents/skills/nextjs/SKILL.md`). A moved page is a permanent redirect. A page behind sign-in redirects to sign-in.
- **Open Graph and Twitter metadata**, with an image of the right size, so a shared link is not blank.
- **One `<h1>`** that matches what the title promises, and headings in order under it. This is a house rule for clarity, not a search-engine requirement.
- **Structured data where a type fits**: organisation and site on the home page, breadcrumb on nested pages, and the type for what the page is (article, product, event, software). Search engines retire rich-result types, so check the engine's current gallery before adding one for the sake of a search feature. Mark up only what is visible on the page. Never invent a rating, a review count or a price. Validate the JSON-LD against the type's required fields. Emit it in a plain script element and escape `<` in the serialised JSON, since it holds user-influenced content.
- **Language.** `lang` on the document. With more than one locale: an alternate for each version, each page listing itself, and every version pointing back at every other, since a search engine ignores alternates that are not reciprocal. Each page's canonical is in its own language. An `x-default` is recommended. `.agents/skills/i18n/SKILL.md` has the rest.
- **Snippet controls on purpose.** `nosnippet` and `max-snippet` limit how a page appears in AI-generated results as well as classic ones. Do not set them by habit.

## What a crawler can read

**The main content is in the server-rendered HTML.** Assume a crawler runs no JavaScript: the major search crawler renders pages, but most AI vendors do not document that theirs do. Content that appears only after a client fetch, behind a tab that mounts on click, or inside a client-only component with server rendering turned off, may not exist for them.

**The metadata is in the `<head>` of the first response.** Recent Next.js versions stream the result of a dynamic metadata function and append it to the body, except for a configured list of crawler user agents that get it in the head. That default list does not cover every AI crawler. When a public route has dynamic metadata, fetch it with the user agents the project cares about and confirm the title and canonical are inside `<head>`. Extend the list in the Next.js config if they are not. Read the installed docs for the option's current name.

- Fetch the page's primary content on the server. Client components can still render it, as long as they render it on the server too.
- Collapsed content is fine when it is in the HTML. Content loaded on expand is not.
- Text in an image needs the same text in the page.
- Links are `<a href>`. Navigation built on click handlers is invisible.
- Check by reading the raw response, with no browser: the content, the title and the canonical must all be there.

## Speed is part of it

Page experience feeds ranking, and a slow page is crawled less. A public page keeps its largest element fast and its layout stable: sized images, the main image prioritised, fonts that do not shift the text, no late-injected banners above content. `.agents/skills/performance/SKILL.md` has the rules.

## URLs last

A URL is a promise. Design it for the content (`/pricing`, `/blog/<slug>`), lower case, hyphenated, with no ids or state that will change. Changing a published URL needs a permanent redirect from the old one in the same change, and the sitemap, canonical and internal links updated. Removing a published page is a product decision.

## The sitemap here

**Under Cache Components a sitemap that reads the database is a set of route handlers, not the `sitemap.ts` convention.** The convention, with `use cache`, is prerendered at build, where the image build has no database, and `generateSitemaps` needs the file count at build and writes no index. So `app/sitemap.xml/route.ts` is the index, `app/sitemaps/pages.xml/route.ts` the home page and the curated collections, and `app/sitemaps/games/[page]/route.ts` the stored games, 45,000 a file. Each awaits `connection()`, then reads through `src/lib/seo/sitemap-reads.ts`: `use cache` for hours under the `sitemap` tag, which the revalidate route marks stale whenever a game is stored, and a failure returned as a value with a zero cache life, so it is never stored and the next request reads again. Within the hour after a good read, a game stored since marks it stale and it keeps serving while it refreshes; past the hour the default handler drops it, and an outage answers 503 with `Retry-After`. A games file past the last answers 404 from the cached count before any page read, so no page number scans the table or fills the cache. A curated collection is listed under its stored spelling, since the curated file's spelling redirects when they differ. `app/robots.ts` stays the convention: it reads no data, so it is prerendered with the build's `SITE_URL`. There is no `lastmod`: `bgg_games.updated_at` moves on every upsert.

## The structured data here

**A stored game's two routes each render one schema.org `BoardGame` through `GameJsonLd`** (`apps/web/src/components/GameJsonLd/`), inside `GameSection` and `CollectionGameSection`, from the game those sections already read: no read of its own. Its `url` is always the canonical `/g/<id>-<slug>` on `siteUrl()`, as both routes' canonical is. The fields are the name, the processed cover only (never BGG's URL), the description flattened as the metadata flattens it (`flattenDescription` in `src/lib/game/description.ts`, whole, not cut to the meta description's length), the player range as a `QuantitativeValue`, its ends ordered as `formatRange` orders them, the longer end of the play time as `PT<minutes>M`, the year as four digits, designers as `Person` and up to five publishers as `Organization`, each with its BGG page as `sameAs` (`/boardgamedesigner/<id>`, `/boardgamepublisher/<id>` in `externalLinks`), the categories as `genre`, and the game's BGG page as `sameAs`. A field with no data, BGG's zero for "not given", or a year before 1 is left out. BGG's placeholder credits, a name wholly in parentheses such as `(Uncredited)` or `(Self-Published)`, name nobody, so they are dropped before the five publishers are counted, and `author` or `publisher` is left out when nothing else remains. There is no `aggregateRating` (BGG's rating is not ours), no artist and no expansion link. `serialiseJsonLd` escapes `<`, U+2028 and U+2029. The waiting page, the not-found page and the error pages carry none, since only a stored game's branch renders it.

Cache Components keeps up to three earlier routes in the page, hidden by `Activity`, so after a second game opens in a collection's pane the document holds the first game's block too, hidden. That is accepted: a crawler loads each address on its own and its first response has one block, the block is inert data, and reopening a game restores its hidden route rather than adding a second copy. `apps/web/e2e/structured-data.e2e.ts` checks both the served HTML and the pane.

## Answer engines

These are about how content is written, and copy is the user's. Propose them when drafting or reviewing page content. Do not rewrite the user's copy to fit them unasked.

- **Lead with the answer.** The first paragraph under a heading says the thing plainly. A model quoting the page takes the nearest clear sentence.
- **Write facts as complete statements**, with the subject named: "Acme exports to CSV and PDF", not "Yes, both". A sentence should survive being quoted alone.
- **Use headings that are the questions people ask**, and give sections anchors so a citation can point at them.
- **Show what makes it trustworthy**: who wrote it, when it was last updated, sources for claims, real numbers.
- **Keep it current.** A stale price or version quoted by a model is worse than no answer.

### Controlling AI crawlers

"AI crawlers" are three different things, and a rule for one does not cover the others. Check each vendor's own crawler documentation for its current user agents.

- **Training crawlers** collect pages to train models.
- **Search-index crawlers** build the index an answer engine cites from. Blocking these removes the site from that engine's answers.
- **User-triggered fetchers** load a page because a person asked the assistant about it. Some vendors document that these may not follow the robots file. Blocking them needs a rule at the CDN or firewall.

Some names used in robots files are control tokens, not crawlers: they make no requests and only tell a vendor whether fetched content may be used for training. They do not affect search ranking.

In a robots file, a group naming a crawler replaces the `*` rules for that crawler. It does not add to them. Repeat every rule the crawler should still obey, and check the CDN or firewall is not blocking a crawler the robots file allows.

**Which of the three classes may fetch the site is the user's decision**, asked once at project kickoff and recorded in the specs. So is publishing an `llms.txt`: the largest search engine states it does not use one, and no major AI vendor was found to document that it does, so treat it as optional and low-value. This was checked in November 2026: recheck before advising on it.

## What needs asking

At intake, for any task that adds or changes a public route: is it indexable, what should its title and description say, what URL, does it replace an existing URL, and which structured-data type describes it. Copy is the user's.

## Checking it

- Read the raw HTML of each changed public route, with no JavaScript, and confirm the content, title, description, canonical, robots directive and JSON-LD.
- Request a missing record and confirm a 404 status, or, where it is decided at request time under Cache Components, a 200 with one `noindex` tag.
- Fetch the same routes with the AI crawler user agents the project allows, and confirm the title and canonical are in `<head>`.
- Open the sitemap and robots output and confirm the route is in or out as decided.
- Run a Lighthouse SEO audit on each changed public route when the browser tool offers one. Treat it as a floor.
- Never state or promise a ranking effect. Nobody outside the engine knows the weights.
- The `seo-review` lens in `.agents/skills/agent-review-lenses/SKILL.md` does the code half. The `app-inspector` subagent does the rendered half.
