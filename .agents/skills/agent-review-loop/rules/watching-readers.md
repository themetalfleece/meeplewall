---
title: Watching the readers
tags: review, subagents, timers, timeouts
---

## Watching the readers

**Spawn every reader in the background, and start a timer in the same message.** A reader spawned in the foreground blocks the session, and no timer can fire.

- **The timer** is a background wait whose exit notifies the session (a backgrounded `sleep <seconds>`): about twice the round check's usual time for the reviewer and the lenses, and twice the reader's own usual time for the inspector and the fix check.
- **Stop it when its readers return**, so it never fires into a later step.
- **When it fires, look at each reader still running**: the commands it has started and how long they have run.
  - Still reading, or still inside the round check: give it one more timer.
  - A reviewer or lens that wandered off the round check: stop it with the task-stop tool, end the test processes it left, and spawn a fresh one. End only processes whose working directory is the review worktree or inside it, never the fresh copy a merge review's full run is in.
  - Stuck on a hung server or command: stop it the same way. For the inspector, restart the dev server before spawning the fresh one.
