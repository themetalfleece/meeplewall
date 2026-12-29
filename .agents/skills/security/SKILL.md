---
name: security
description: >-
  What a change must prove so it does not open a hole, written for a Next.js App
  Router app that holds user data. Read before adding or changing a Server
  Action, a route handler, a page that shows user data, a proxy or middleware
  matcher, a cached read, an env var, a webhook, an upload, or a call to a URL a
  user influences, and at intake when a task touches any of them. Covers the
  per-endpoint proof table, the project security model, and the traps where
  Next.js makes server code reachable or server data visible.
upstream: openai/skills
---

# Security

Most holes in an app like this are missing checks, not broken ones: an action nobody thought of as an endpoint, a query without the owner in its `where`, a cached read that forgot who asked. So the main rule here is a table that makes each check visible, and the rest is where to look.

The rule files are condensed from the Next.js security reference in OpenAI's skills (see `.agents/skill-lock.json`). Before relying on what a framework API does, read the installed version's docs (`.agents/skills/nextjs/SKILL.md`): caching and Server Action behaviour change between releases.

## The project security model

A project keeps `SECURITY_MODEL.md` at its root, from `.agents/templates/SECURITY_MODEL.md`. It names what these rules cannot know: the roles, which tables are scoped to an owner or tenant and the one helper that scopes them, which fields are personal data, and the rate limiter. Read it before the rules. When a change adds a table, a role or a personal-data field, update it in that change.

**The model must stay true.** Every path, function and table it names has to exist. A task that renames or removes one updates the model in the same change, and a reviewer who finds a name in the model that the code no longer has reports it. Its numbered invariants are cited by number in findings and are never renumbered.

If the project has none, say so to the user at intake and offer to write it. Do not guess its contents.

## Rules

Start with the first. It sends you to the others.

- `endpoint-proof` - one row per entry point the change adds or touches, each cell filled from the code
- `access-control` - who is asking, whether this row is theirs, and why a proxy check is not enough
- `data-exposure` - what crosses to the browser, into a shared cache, into a log or an error
- `untrusted-input` - validation, injection, user-influenced URLs, redirects, paths, uploads, webhooks
- `abuse-limits` - rate limits and size bounds on what costs money or can be guessed

## When it applies

- **At intake.** The Access and Abuse lenses in `.agents/skills/agent-intake/SKILL.md` ask who may do this and to whose data. Those are the user's decisions. Record them.
- **While building.** Fill the proof table as you write each entry point, not afterwards.
- **In review.** The `security-review` lens in `.agents/skills/agent-review-lenses/SKILL.md` rebuilds the table from the diff without seeing yours.

The final report includes the table for any change that added or changed an entry point.

## What these rules do not cover

Dependency advisories are the audit script's job (`.agents/skills/package-management/SKILL.md`). Secrets in env files are covered by `.agents/skills/env-config/SKILL.md`. Security headers are set once in the Next.js config (`.agents/skills/nextjs/SKILL.md`). CSP and TLS belong in the project's own docs.

The agent's built-in security review command is a second finder. Run it when the session offers it, treat its output as candidates to check, and where it and the proof table disagree, the table decides. It does not cover rate limits.
