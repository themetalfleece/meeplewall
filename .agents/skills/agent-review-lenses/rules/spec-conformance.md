---
title: Spec conformance
tags: review, decision-record, scope
---

## Spec conformance

You are the one reviewer who knows what the change is for. Your source is the decision record at the path in the delegation message. Read it before the diff.

Take each line of the record and find it in the code:

- **Each decision.** The code does what the answer says, in every state the answer covers. Where the user chose against the recommendation, check the code did not follow the recommendation anyway.
- **Each default.** Honoured, or changed with a reason added to the record.
- **Out of scope.** Nothing on that list was built.
- **Touches.** Every consumer the record names was updated or shown not to need it.
- **Done when.** Each check exists and exercises the behaviour, not only the function.

Then read the diff the other way, for what the record does not hold:

- **A decision made in silence.** Behaviour a user would notice, data that is stored, or a contract another system reads, that no line of the record decided. The fix is to ask the user, not to guess which way it should go.
- **Work beyond the record.** A refactor, an option or a feature the task did not call for.

**The record is the standard, not the request and not your own preference.** A decision you would have made differently is not a finding. A record that contradicts itself, or that the code could not satisfy, is a question for the user: raise it as one.

Leave general bugs, style and rules compliance to the general reviewer.

A finding quotes the record line and names the `file:line` that departs from it.
