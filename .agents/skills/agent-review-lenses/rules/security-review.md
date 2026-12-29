---
title: Security review
tags: review, security, access-control, data-exposure
---

## Security review

Rebuild the proof table from the diff, without the implementer's copy. Read `.agents/skills/security/SKILL.md`, its `endpoint-proof` rule, and the project's `SECURITY_MODEL.md` if one exists.

1. **List the entry points yourself.** Search the changed files for `"use server"`, exported route methods, pages and layouts that read user data, webhook and job handlers, and the proxy or middleware file. Add any entry point that reaches changed code through a call, since a changed helper changes every action that uses it.
2. **Fill each row from the code.** For every cell, find the line that does the check and confirm it runs before the data is touched and cannot be skipped.
3. **Try each row as an attacker with a valid account for someone else.** Change the id. Call the action without rendering the page. Send a field the form does not have. Call it a thousand times.
4. **Follow the data out.** For each value read from a scoped table or listed as personal data, trace it to every place it leaves: props into a client component, a returned object, a cache, a log line, an analytics event, an error.
5. **Walk the other rules** (`access-control`, `data-exposure`, `untrusted-input`, `abuse-limits`) against what the diff adds.

An empty cell with no stated reason is a finding. So is a query on a scoped table that bypasses the model's helper, and a new table, role or personal-data field the model does not list.

A missing rate limit is a finding only on the kinds of entry point `abuse-limits` names. Missing hardening with no path to harm (a header, a generic best practice) is not a finding.

A finding names the entry point, the request that exploits it in one or two sentences, and what the attacker gets. Priority follows the harm: another user's data read or changed, or an unauthenticated write, is `[CRITICAL]`.
