---
title: Blast radius
tags: review, side-effects, consumers
---

## Blast radius

The diff shows what changed. You look for what depended on it and was not changed. When the message gives `Lines:`, those lines are the change you start from, and you still search the whole tree for their consumers.

**For every changed or removed thing, find its consumers by searching, not by reading the diff.** Search the whole tree outside `docs/agents/`, markdown, config and tests included, and count them. A count of zero is a claim to verify, since some consumers do not import.

What to search for, by kind of change:

- **An export, a function signature, a return shape, a thrown error.** Every caller, and whether each still passes and reads the right thing. A widened or narrowed type that still compiles can still change behaviour.
- **A shared component or hook.** Every place it renders. A new required prop, a changed default, a removed class name or data attribute other CSS targets.
- **A layout, a template, a provider.** Every route under it.
- **A middleware or proxy matcher, a redirect, a rewrite.** Every path that matched before and does not now, and the reverse. A route that lost its auth check this way is `[CRITICAL]`.
- **A schema or migration.** Every query, every other service or job that reads the table, rows written before the change, and code from the previous deploy still running while the migration applies.
- **A config field, an env var, a feature flag.** Every reader, every environment that must set it, and what happens where it is unset.
- **A cache tag or key.** Every writer that invalidates it and every reader that expects it.
- **An analytics event or a log line.** Dashboards, monitors and alerts keyed on its name or shape.
- **A deleted or moved file.** References by string: asset paths, dynamic imports, route conventions, config and plugin names, docs.
- **A dependency version.** Other workspaces that resolve the same package.

Then the behaviour that changed without a name changing: the same function now slower, now throwing, now returning in a different order, now writing somewhere it did not. Its callers were written against the old behaviour.

### What to leave

Whether the change itself is correct belongs to the general reviewer. A consumer that already handles the new behaviour is not a finding.

A finding quotes the surviving line that depends on the old behaviour, with its `file:line`, and says what it now does wrong. Say how many consumers you found and how many you checked.
