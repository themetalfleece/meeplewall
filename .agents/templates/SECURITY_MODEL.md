# Security model

<Copy to the project root and fill in. The `security` skill and the `security-review` lens read this file before anything else. Keep it to facts a reviewer needs and cannot see in a diff.>

## Who uses the system

| Role        | Signs in with                               | May do                              |
| ----------- | ------------------------------------------- | ----------------------------------- |
| <anonymous> | -                                           | <read public pages>                 |
| <member>    | <session cookie>                            | <read and change their own records> |
| <admin>     | <session cookie, role from the users table> | <...>                               |

Where the session is read on the server: `<path, function>`.

## Scoped data

Every query on these tables goes through the helper named here. A query that does not is a finding.

| Table        | Scoped to           | Helper             |
| ------------ | ------------------- | ------------------ |
| `<invoices>` | `<organisation_id>` | `<path, function>` |

Tables that are deliberately global: <list, with the reason>.

## Personal data

| Field           | Purpose                | Basis      | Kept for                           | Where it may go                         | Where it may never go                                                         |
| --------------- | ---------------------- | ---------- | ---------------------------------- | --------------------------------------- | ----------------------------------------------------------------------------- |
| `<users.email>` | <sign-in and receipts> | <contract> | <life of the account plus 30 days> | <the database, the email provider (EU)> | <logs, analytics, error messages, client props beyond the owner's own screen> |

The `privacy` skill says what each column obliges.

## Invariants

<Numbered statements that must always hold, each with the code that enforces it. A reviewer cites the number. Never renumber: retire one by striking it through.>

1. <Every query on a scoped table goes through its helper.> Enforced by `<path, function or lint rule>`.
2. <No route under `/app` renders without a session.> Enforced by `<path>`.

## Entry points that are public by design

<Each route, action or webhook that needs no session, and why.>

## Shared protections

- Rate limiter: `<path, function>`, backed by `<store>`.
- Input validation: `<the schema library and where schemas live>`.
- Webhook verification: `<path, function>` per provider.
- Outbound request allow-list: `<path>`.

## Accepted risks

<Dated, one line each: the risk, why it is accepted, and what would change that.>
