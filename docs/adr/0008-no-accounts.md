# 0008. No accounts

- **Date:** 2026-12-15
- **Status:** accepted

## Context

Every collection on BGG is public, and nothing here is edited.

## Numbers on the day

- No personal data beyond what BGG publishes.

## Options

|                                | No accounts                               | Optional sign-in       |
| ------------------------------ | ----------------------------------------- | ---------------------- |
| Meets which numbers            | Nothing to secure or delete               | Self-serve removal     |
| Fails or strains which numbers | Owners cannot remove their own collection | Auth to run and secure |
| New things to operate          | Nothing                                   | An auth library        |
| Cost at the stated volume      | None                                      | Time                   |
| What breaks when it is down    | -                                         | Sign-in                |
| Cost to change later           | Medium                                    | High                   |

## Decision

No accounts. Removal requests come by email and the operator handles them. Since 2026-12-22 they come as a message from the BGG account itself, and by email only when the account is lost.

## Consequences

There is no session, so there are no scoped tables.

## Revisit when

Owners want to customise their wall, or removal requests become frequent.
