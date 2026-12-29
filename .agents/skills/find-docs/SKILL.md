---
name: find-docs
description: >-
  How to look up current documentation for a library, framework, SDK or CLI. Read
  before answering an API-syntax, configuration or migration question from
  memory, and before guessing at a signature. Training data goes stale on API
  details. Check the installed copy first and fall back to Context7 for
  packages that ship no docs.
upstream: upstash/context7
---

# Finding documentation

Forked from the Context7 `find-docs` skill (see `.agents/skill-lock.json`), with a local-first precedence added.

## Precedence: the installed copy wins

**Check `node_modules/<package>/` first.** Many packages ship their documentation inside the tarball, and Next is the case that matters most: `node_modules/next/dist/docs/` is the documentation for the **exact version installed**.

That beats any published or remembered source, because a published doc site describes the latest release and the project may not be on it. The installed version can have breaking changes against most training data. See `.agents/skills/nextjs/SKILL.md`.

So the order is:

1. `node_modules/<package>/` for bundled docs, and the package's own `.d.ts` files for signatures.
2. Context7, for a package that ships no usable docs.
3. Your own knowledge, only after saying that is what you are relying on.

**Never assert an SDK capability from documentation alone.** An advertised feature can be a stub. When the claim matters, grep the published bundle in `node_modules` and confirm the implementation exists.

## Context7

Two steps: resolve a library name to an id, then query docs with that id.

```bash
ctx7 library <name> "<query>"
ctx7 docs <libraryId> "<query>"
```

**Pick the program once, before the first command.** A repository can put its own programs first on `PATH`, for example in `node_modules/.bin`. Run `type -a ctx7 pnpm node` and resolve each path you will use, and the first `node`, with `realpath`. Use only programs that live outside the repository, by absolute path.

1. An installed `ctx7`: run that path.
2. Otherwise the project's package manager: `<path to pnpm> dlx ctx7@latest` in place of `ctx7`, from the project directory.

With neither, or with a `node` inside the repository, do not run it, and tell the user why. The second way reads project settings that can run code, so where there is a sandbox it always runs inside it.

You must call `library` first to obtain a valid id, unless you already have one in the form `/org/project` or `/org/project/version`.

**Cap: three calls per question.** If you have not found it after three, use the best result you have.

### Resolving

```bash
ctx7 library React "How to clean up useEffect with async operations"
ctx7 library "Next.js" "How to set up app router with a proxy"
```

Use the official name with its punctuation: "Next.js" not "nextjs", "Three.js" not "threejs". If results look wrong, try an alternate spelling before changing the query.

Always pass a query. It is required and it ranks the results.

Each result carries a library id, name, description, code-snippet count, source reputation and benchmark score. Prefer exact name matches, high snippet counts and high reputation. If several match well, say so and proceed with the most relevant.

**Pass the project's version with `--tag`**, exact or as the manifest writes it (`--tag 16.2.9`, `--tag ^16.2.0`), even when the `library` output does not list it: Context7 serves the indexed version that covers it.

### Querying

```bash
ctx7 docs /reactjs/react.dev "How to clean up useEffect with async operations"
```

One topic per query. Split "routing and auth and caching" into separate calls unless the question is about how they interact.

Be specific. `"React useEffect cleanup function with async operations"` returns something useful; `"hooks"` does not.

Describe what to look up in the library's documentation, not the task you are completing.

**Never put sensitive information in a query.** No API keys, credentials, personal data or proprietary code.

## Failures

On a quota error, say the quota is exhausted and that you are answering from training knowledge, which may be outdated. Suggest `ctx7 login` for higher limits.

**Never silently fall back to training data.** Always say why the lookup did not happen.

Under a sandbox, a DNS or network failure (`ENOTFOUND`, host resolution failure, `fetch failed`) means the sandbox has no network, so a retry inside it fails too. Only an installed `ctx7` from outside the repository may run outside the sandbox. Otherwise say the lookup was blocked.

## Common mistakes

- Library ids need the leading `/`: `/reactjs/react.dev`, not `reactjs/react.dev`.
- `docs` without a resolved id fails. Run `library` first.
- Single-word queries return generic results.
- Skipping step 1 of the precedence list. The installed copy is usually right there.
