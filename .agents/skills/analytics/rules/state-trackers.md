---
title: Trackers that observe state
tags: analytics, effects, funnels
---

## Trackers that observe state

A tracker that watches state instead of a handler (a deadline passing, a read failing) keeps watching after the user has acted. Each rule below comes from a wrong event that shipped:

- **Report a rise with one shared rise-detecting hook, never a hand-rolled edge detector.** Suppress a window by passing the hook a suppression flag, never by masking the condition (`isExpired && !isSubmitInFlight`). The masked value rises again the moment the window ends, so the same occurrence is reported late. The hook records a rise during the window and swallows it.
- **Suppress while the user's own action is in flight.** A value held through a submit can still cross its deadline. Reporting it double-counts a lapse the submit already reports as a failure, and puts an "expired" event between "submitted" and "confirmed" in the funnel.
- **React Query keeps `data` when a refetch fails, and sets `isError` anyway.** `isError` alone is not "nothing to show". A failure event for a background read is gated on there being no data held, or it reports a failure while a usable result is on screen.
- **A funnel's join keys come from the source the first event used.** Every event in one funnel carries the same identity keys, read from one place. A later page that re-derives them from display data (labels, names) silently breaks the join for exactly the entries whose display and identity differ.
- **Wait for a value to settle with a timer-based hook, not a debounced value.** A debounced value starts out equal to its input, so a "report once it held still" built on it fires at once for a value already present at mount. A settle hook runs a timer instead: schedule the value from the effect or handler that sees it, cancel in the effect cleanup, and flush when the control closes so the last value is not lost.
- **A picker closes before the pick commits.** A control that calls `onSelect` and then `onClose` in the same handler closes before the pick's state commits. Compare the picked id with the selection captured at open, never the current one.
- **A once-only outcome is reported by whichever surface sees it first.** Persist a "reported" flag with the record (written `false` when the operation starts) and claim it before sending. A record without the flag never reports late, since nothing would stop every visit from counting it again.
- **Report from every branch a page can end on, not only the one that renders the tracker.** When a page replaces its normal view with a failed state, a tracker inside the normal view never sees that outcome; put one at the page level for it. A baseline that distinguishes "seen live" from "seen later" waits for the first real answer, since "not failed" means "not known" until then.
- **A once-only report waits for an outcome that cannot change.** A state that displays as a failure but can still recover is not final. Spending the single report there hides the eventual success.
- **Fire "prompt requested" where the prompt opens.** Call it just before the call that shows the prompt, after code loading, reads and pre-flight guards. Firing it earlier makes a guard failure look like a prompt the user saw, and inflates the time-to-confirm measurement.
- **Note an in-app action before its async work starts, and hold it until the work settles.** A store can change state while the action's teardown is still pending. Noting the action after the await, or relying on a time window alone, attributes the app's own action to an outside cause when the teardown is slow.
- **A shared session can change without the user touching this control.** Attribute a change within a few seconds of any in-app action to the app, and report only the rest as external.
- **Key a per-entity view by its id when its trackers hold per-entity refs.** A dynamic route reuses the component across ids; without the key a once-only report and its baseline carry over to the next entity.

Each needs a test at the call site, not only on the tracker: drive the real hook through the window (fake timers past the deadline while a submit is in flight, then the submit ending) and assert nothing fires.
