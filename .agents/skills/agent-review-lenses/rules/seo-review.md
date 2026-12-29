---
title: SEO review
tags: review, seo, metadata, crawlers
---

## SEO review

Read `.agents/skills/seo/SKILL.md`, and the project's specs for which routes are indexable.

1. **List the routes the diff adds or changes** that are reachable without signing in, and any private route it adds. Find them from the route files, not from memory.
2. **For each indexable route**, find in the code: the title and description and what they are built from, the canonical and the origin it uses, its sitemap entry, its robots directive, its Open Graph image, and its structured data. A missing one is a finding. A duplicate of another route's title or description is a finding.
3. **For each private or non-indexable route**, find the `noindex` and confirm it is absent from the sitemap.
4. **Trace the primary content** of each indexable route to where it is fetched. Content that only a client-side fetch or a client-only component produces is a finding, since a crawler without JavaScript sees none of it.
5. **Check status codes**: a missing record goes through the not-found path, called before the first Suspense boundary so the status is a real 404, and a changed or removed URL has a permanent redirect in the same diff.
6. **Check links**: navigation to an indexable page is an `<a href>`.

Copy quality and keyword choice are the user's. Do not raise them. A finding names the route and what a crawler receives instead of what it should.

List under "Follow-ups" the rendered checks this change calls for: the raw HTML of each route, the sitemap output and the 404 status.
