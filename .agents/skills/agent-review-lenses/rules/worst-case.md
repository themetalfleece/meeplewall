---
title: Worst case
tags: review, adversarial, failure-chains
---

## Worst case

Read the change by trying to break it. Other passes check the code against a standard. You construct the sequence of events that makes it fail: this happens, so that happens, so this is left wrong.

Adapted from the adversarial reviewer in Every's compound-engineering plugin (see `.agents/skill-lock.json`).

Scale the effort to the diff. A small change with one risk gets its assumptions checked. A change to auth, money, stored data or a migration gets all five techniques and more than one pass over the places where components meet.

### Break an assumption

List what the code takes for granted, then build the input or condition that violates each one and trace where it goes.

- **Shape.** A response that is always JSON, a key that is always set, a list with at least one item.
- **Order.** Initialisation done before the first request, events arriving in sequence, cleanup after the last operation.
- **Timing.** An operation finishing inside a timeout, a resource existing when it is read.
- **Range.** A positive id, a non-empty string, a small count.
- **Reach, in a deletion.** Nothing uses the deleted file any more. Static imports are not the only readers: look for references by string, routes resolved from file names, and registrations the file made on import.

### Break a composition

Each side is correct alone and the pair is not. The caller passes what the callee does not expect, or reads its return value differently. One side throws an error the other does not catch. One assumes the other already ran and nothing enforces it.

### Build a cascade

Start from one failure and follow it.

- A timeout triggers a retry, which adds load, which causes more timeouts.
- A partial write is read by the next step, which decides on incomplete data.
- **The recovery path fails.** The retry creates a duplicate, the rollback leaves an orphan, the error handler throws.

### Misuse without malice

Ordinary use that goes badly: the same action submitted many times, a request that lands during a deploy or between an invalidation and the refill, input at the exact limit, a value that is valid and makes no sense.

### A check that passes while the real thing fails

When the diff is itself a guard (a CI gate, a test helper, a mock, a build step), its risk is that it goes green while production is broken. Build the case where the guard passes and what it protects fails. Check that it runs the same inputs, environment and commands as the real thing, and that it asserts on the real output and not a stand-in.

### What to leave

A single logic bug with no knock-on effect, a known vulnerability pattern, a missing index, and a test gap belong to the general reviewer. Interleavings of two server executions belong to `server-concurrency`. Your ground is what emerges from combinations and sequences.

Title each finding by the scenario: "Payment timeout triggers a second charge on retry", not "Missing timeout handling". Write the steps in order in the `Issue` line.
