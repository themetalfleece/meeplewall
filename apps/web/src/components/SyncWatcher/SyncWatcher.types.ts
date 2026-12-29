import type {
  CollectionStatus,
  SyncRefusal,
  SyncStatus,
} from "@/lib/sync/sync-status";

export interface SyncWatcherProps {
  username: string;
  initialStatus: CollectionStatus;
  /** When the stored collection was fetched, or null before the first sync. */
  fetchedAt: string | null;
  /** True when the copy is missing or over a day old, so this view asks for a sync once. */
  needsSync: boolean;
  /** How many games and expansions the page shows. */
  gameCount: number;
}

/**
 * Which start route a request goes to: `sync` for the sync a stale or missing copy needs, under
 * the caps; `refresh` for the button over a stored copy.
 */
export type StartKind = "sync" | "refresh";

/** What asking to start a sync came back with. Only a network failure or a 5xx is thrown. */
export type StartResult =
  | { kind: "accepted"; status: SyncStatus }
  | { kind: "not_found"; status: SyncStatus }
  | { kind: "throttled"; status: SyncStatus; retryAfterSeconds: number }
  | { kind: "refused"; refusal: SyncRefusal };
