---
title: The inspector's ground
tags: inspector, server, stand-ins
---

## The inspector's ground

The review loop runs the app inspector every round (`.agents/skills/agent-review-loop/SKILL.md`), and setting up what it drives can take most of its time. A project that runs the loop often gives it a ground it brings up in one command:

- **One script brings it up and takes it down**, for example `pnpm inspect:up` and `pnpm inspect:down`: a production build served on its own port, any worker the screens depend on, the stand-ins for third-party services, the database migrated and seeded with the records and test accounts the screens need. The project's entry in this skill names the script, the base URL, the seeded accounts and how a test account signs in.
- **It is idempotent.** Run again, it reuses the running set while the build still matches the sources (a turbo hash serves), and rebuilds and restarts only what changed: a change to a stand-in's sources restarts the set without a rebuild. Taking it down checks its ports are free.
- **It stops only what it started.** It records each process it spawns with something a reused pid cannot fake, such as the start time the kernel reports for it (`/proc/<pid>/stat` on Linux), not its command line, which some servers rewrite. Before reusing or signalling a recorded process it checks that mark, and drops a pid another process has taken since without signalling it. Where the mark cannot be read (no `/proc`, as on macOS), no recorded process can be shown to be its own: taking the ground down signals nothing and reports each recorded port still held, for a person to stop by hand. Bringing it up refuses, naming the port, when one of its ports is held by a process it did not start, such as a local run of the production image on the same port.
- **It serves a copy of the build**, outside the directory the gate builds into, so a later build or end-to-end run in the worktree never changes what it serves and it may stay up while a reader of the round runs the round check. Bringing it up builds in the worktree, so never run it while a gate, a round check or another build runs there.
- **It never takes the dev server's port**, and it keeps its process ids and logs in a git-ignored directory.
- **Nothing leaves the machine.** The inspector's browser blocks every request that is not to `localhost` or `127.0.0.1`, as the end-to-end suite does, and answers each third-party script the screens load (a bot check's widget, a map, a payment form) with the stand-in the suite uses, fetched from the stand-in once and served as `text/javascript`. The stand-in's server verifies what the widget hands out exactly as in the suite. In Playwright, routes run newest first, so the block is set up first and each answer after it:

  ```ts
  await context.route(
    /^https?:\/\/(?!localhost[:/])(?!127\.0\.0\.1[:/])/,
    (route) => route.abort("internetdisconnected"),
  );
  const widget = await (await fetch(STAND_IN_SCRIPT_URL)).text();
  await context.route(THIRD_PARTY_SCRIPT_PATTERN, (route) =>
    route.fulfill({ status: 200, contentType: "text/javascript", body: widget }),
  );
  ```

  A browser tool that cannot block and answer requests cannot keep this rule. The inspector then reports every route that loads such a script as not run, with that reason, and does not open it.
