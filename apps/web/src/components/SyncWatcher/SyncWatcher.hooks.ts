import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { preloadTurnstileScript } from "@/components/Turnstile/Turnstile.data";
import { useTurnstileToken } from "@/components/Turnstile/Turnstile.hooks";
import { useCoversWait } from "@/lib/live/covers-wait";
import { useStatusPoll } from "@/lib/live/status-poll";
import { whenOnline } from "@/lib/live/when-online";
import { routes } from "@/lib/navigation/route-params";
import {
  type CollectionStatus,
  collectionStatusSchema,
  isSyncActive,
  type SyncStatus,
} from "@/lib/sync/sync-status";
import {
  buttonStartKind,
  finishedAfterPage,
  refreshGapMs,
  startSync,
  syncStatusQueryKey,
} from "./SyncWatcher.data";
import type { StartKind } from "./SyncWatcher.types";

/**
 * Re-renders the route as a watched sync stores more games and as covers arrive, at most once
 * every `refreshGapMs`, the last change always shown, and at once when the sync ends. A refresh
 * planned as the visitor leaves is made up for when Next shows the kept page again.
 */
export function useRefreshOnSyncProgress({
  status,
  gameCount,
}: {
  status: CollectionStatus;
  /** How many games the page shows, which sets how often it may refresh. */
  gameCount: number;
}): void {
  const router = useRouter();
  const previous = useRef(status);
  const refreshedAt = useRef(0);
  const planned = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Outlives the planned timer, which goes with the effects of a page Next hides.
  const isOwed = useRef(false);
  const gap = refreshGapMs(gameCount);

  useEffect(() => {
    const before = previous.current;
    previous.current = status;
    const ended =
      isSyncActive(before) &&
      (status.state === "succeeded" || status.state === "failed");
    const storedMore =
      status.state === "running" &&
      status.stored !== null &&
      status.stored > (before.stored ?? 0);
    const coversChanged = status.coversPending !== before.coversPending;

    function refresh() {
      clearTimeout(planned.current);
      planned.current = undefined;
      isOwed.current = false;
      refreshedAt.current = Date.now();
      router.refresh();
    }

    if (ended) {
      refresh();
      return;
    }
    isOwed.current ||= storedMore || coversChanged;
    if (!isOwed.current || planned.current !== undefined) {
      return;
    }
    const wait = refreshedAt.current + gap - Date.now();
    if (wait <= 0) {
      refresh();
      return;
    }
    planned.current = setTimeout(refresh, wait);
  }, [status, gap, router]);

  useEffect(() => {
    return () => {
      clearTimeout(planned.current);
      planned.current = undefined;
    };
  }, []);
}

/**
 * What a user's collection waits on, followed through the shared status poll while a sync waits or
 * runs or covers are still to come, starting from what the server rendered.
 */
export function useCollectionStatus({
  username,
  initialStatus,
  gameCount,
}: {
  username: string;
  initialStatus: CollectionStatus;
  gameCount: number;
}): CollectionStatus {
  // The count of missing covers no more is expected of; any other count is waited for again.
  const [givenUpOn, setGivenUpOn] = useState<number | null>(null);
  const { status } = useStatusPoll({
    queryKey: syncStatusQueryKey(username),
    url: routes.syncStatus(username),
    eventsUrl: routes.syncEvents(username),
    schema: collectionStatusSchema,
    initialStatus,
    isWaiting: (polled) =>
      isSyncActive(polled) ||
      (polled.coversPending > 0 && polled.coversPending !== givenUpOn),
  });
  if (givenUpOn !== null && status.coversPending !== givenUpOn) {
    setGivenUpOn(null);
  }
  useCoversWait({
    coversPending: status.coversPending,
    onGiveUp: () => setGivenUpOn(status.coversPending),
    onStartOver: () => setGivenUpOn(null),
  });
  useRefreshOnSyncProgress({ status, gameCount });

  return status;
}

/**
 * The request that starts a sync: a fresh Turnstile token, then the start route `kind` names. An
 * answer carrying a status replaces the polled one, which starts the polling. A finished sync
 * newer than the page's copy re-renders the route, since nothing will poll for it.
 */
export function useStartSync({
  username,
  fetchedAt,
}: {
  username: string;
  fetchedAt: string | null;
}) {
  const queryClient = useQueryClient();
  const getToken = useTurnstileToken();
  const router = useRouter();

  return useMutation({
    mutationFn: (kind: StartKind) => startSync({ username, kind, getToken }),
    onSuccess: async (result) => {
      if (result.kind === "refused") {
        return;
      }
      const queryKey = syncStatusQueryKey(username);
      // A poll read before the request committed must not land after its answer.
      await queryClient.cancelQueries({ queryKey });
      // The answer says nothing of covers, so the count the page had stands.
      queryClient.setQueryData<CollectionStatus>(queryKey, (previous) => ({
        ...result.status,
        coversPending: previous?.coversPending ?? 0,
      }));
      if (finishedAfterPage({ result, fetchedAt })) {
        router.refresh();
      }
    },
  });
}

/**
 * Asks for a sync once when the page opened on a missing or day-old copy. It runs in the browser,
 * after the bot check, so a crawler or a visit without JavaScript never queues one. A page that
 * opens offline asks once the connection returns.
 */
export function useSyncOnVisit({
  needsSync,
  start,
}: {
  needsSync: boolean;
  start: (kind: StartKind) => void;
}): void {
  const asked = useRef(false);

  useEffect(() => {
    if (!needsSync || asked.current) {
      return;
    }
    return whenOnline(() => {
      asked.current = true;
      start("sync");
    });
  }, [needsSync, start]);
}

/**
 * The sync button's state and click handler. A press asks again what the last refused request
 * asked, else what `buttonStartKind` picks. The button is busy while the request is out or a
 * sync waits or runs, and a click then does nothing: it stays mounted and focusable, so keyboard
 * focus never drops to the page.
 */
export function useSyncButton({
  username,
  status,
  fetchedAt,
  needsSync,
}: {
  username: string;
  status: SyncStatus;
  fetchedAt: string | null;
  needsSync: boolean;
}) {
  const startRequest = useStartSync({ username, fetchedAt });
  const isBusy = isSyncActive(status) || startRequest.isPending;
  const { mutate } = startRequest;

  if (needsSync) {
    // A visit's sync asks for a token on its own, so the page's HTML hints the script in.
    preloadTurnstileScript();
  }
  useSyncOnVisit({ needsSync, start: mutate });

  function handleSyncClick() {
    if (isBusy) {
      return;
    }
    const lastKind = startRequest.variables;
    if (startRequest.data?.kind === "refused" && lastKind !== undefined) {
      mutate(lastKind);
      return;
    }
    mutate(buttonStartKind(fetchedAt));
  }

  return { startRequest, isBusy, handleSyncClick };
}

/**
 * Tells the server once per page view that this collection was shown, so retention keeps it.
 * Uses `sendBeacon`, which outlives the page, or a keepalive `fetch` where it is missing.
 */
export function useViewBeacon(username: string): void {
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current) {
      return;
    }
    sent.current = true;
    const url = routes.view(username);
    if (
      typeof navigator.sendBeacon === "function" &&
      navigator.sendBeacon(url)
    ) {
      return;
    }
    fetch(url, { method: "POST", keepalive: true }).catch(() => undefined);
  }, [username]);
}
