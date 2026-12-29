# `no-bgg-in-web`

`apps/web` never imports the BGG client or the sync service.

|          |                                                       |
| -------- | ----------------------------------------------------- |
| Runs on  | `apps/web`                                            |
| Plugin   | `lint/plugins/no-bgg-in-web.grit`                     |
| Suppress | `// biome-ignore lint/plugin/no-bgg-in-web: <reason>` |
| Rule doc | `SECURITY_MODEL.md`, invariant 1                      |

## Why

Only the sync worker calls BoardGameGeek, at the pace its licence allows and with the only copy of the token. A call from the web app would escape the shared rate limit and put the token on a public server.

## Not allowed

```tsx
import { createBggThingClient } from "@meeplewall/boardgamegeek/thing";
import { CollectionSyncService } from "@meeplewall/collection-sync/collection-sync-service";
```

## Allowed

```tsx
import { requestCollectionSync } from "@meeplewall/collection-sync/request-sync";
import { getCollectionList } from "@meeplewall/db/repositories/collections";
```

## How to fix

Queue a sync or a game fetch, and read the stored copy from the database.

## Limits

It matches the module's name in any string, so a dynamic `import()` and a test's mock are reported. A package that re-exported the client would pass.
