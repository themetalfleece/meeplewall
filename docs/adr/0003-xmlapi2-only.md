# 0003. BGG data from XMLAPI2 only

- **Date:** 2026-12-15
- **Status:** accepted

## Context

Game data came from `api.geekdo.com`, which BGG's API terms treat as unlicensed for third parties. The user now holds an XMLAPI2 token.

## Numbers on the day

- `thing` takes up to 20 ids per request.
- The client runs at about one request every 5 seconds for collections and 2 a second for geekdo today.
- Unknown: whether `thing` serves every field the pages use (open question).

## Options

|                                | XMLAPI2 only                                | XMLAPI2 plus geekdo photos      | Keep geekdo      |
| ------------------------------ | ------------------------------------------- | ------------------------------- | ---------------- |
| Meets which numbers            | Licensed; one client, one token             | Keeps a path to real box sides  | No migration     |
| Fails or strains which numbers | Fewer fields than geekdo; no gallery photos | Still unlicensed for the photos | Breaks the terms |
| New things to operate          | Nothing new                                 | Two clients                     | Nothing new      |
| Cost at the stated volume      | Free                                        | Free                            | Free             |
| What breaks when it is down    | Syncs                                       | Syncs                           | The licence      |
| Cost to change later           | Low                                         | Medium                          | High             |

## Decision

XMLAPI2 for collections and game data. The geekdo client and its schemas are retired. Fields XMLAPI2 lacks are dropped from the pages.

## Consequences

Licence-safe. Real box sides from gallery photos are out of reach (`box.md`).

## Revisit when

BGG licenses gallery photos, or XMLAPI2 drops a field a page needs.
