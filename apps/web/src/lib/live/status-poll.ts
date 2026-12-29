import { useState } from "react";
import { type QueryKey, useQuery, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { useLiveUpdates } from "./live-updates.client";
import { requestDeadline } from "./request-deadline";

/** How often a page asks a status route whether the work it waits on has finished. */
export const STATUS_POLL_INTERVAL_MS = 2_000;

/** A status route's answer when the database ran out of time: the work may still be going. */
const busyRefusalSchema = z.object({ refusal: z.literal("busy") });

/** One read of a status route: the status, or `busy` when the route could not read it in time. */
export type PolledStatus<Status> =
  { kind: "status"; status: Status } | { kind: "busy" };

/**
 * Reads a status route once, never from a cache, and parses its body with `schema`. A 503 whose
 * body is `{ refusal: "busy" }` is `busy`, not a failure. Rejects on any other non-2xx answer or
 * an unexpected body. Client code: no server import.
 */
export async function fetchPolledStatus<Status>({
  url,
  schema,
  signal,
}: {
  url: string;
  schema: z.ZodType<Status>;
  signal: AbortSignal;
}): Promise<PolledStatus<Status>> {
  const response = await fetch(url, {
    signal: requestDeadline(signal),
    cache: "no-store",
  });
  if (response.status === 503) {
    const body: unknown = await response.json().catch(() => null);
    if (busyRefusalSchema.safeParse(body).success) {
      return { kind: "busy" };
    }
  }
  if (!response.ok) {
    throw new Error(`Status route ${url} answered ${response.status}`);
  }
  const body: unknown = await response.json();

  return { kind: "status", status: schema.parse(body) };
}

/** The polled status, and when it was last set, which changes even when an answer repeats. */
export interface StatusPoll<Status> {
  status: Status;
  updatedAt: number;
}

/**
 * The one way a page waits on work the server runs. While `isWaiting` says the status waits, the
 * page follows `eventsUrl`, a stream that sends the status whenever it changes. While that stream
 * does not deliver, TanStack Query asks `url` every `STATUS_POLL_INTERVAL_MS` instead: before it
 * connects, while it reconnects, where something blocks it, and after it ended with the page still
 * waiting. A hidden tab does neither. It starts from `initialStatus`, which a page rendered or
 * knows, and does not ask again at once on mount. A `busy` answer keeps the last status, so
 * polling goes on; a failed read keeps it too, after TanStack's retries. Setting the query's data
 * under `queryKey`, as a start request's answer does, starts the wait when that status waits.
 */
export function useStatusPoll<Status>({
  queryKey,
  url,
  eventsUrl,
  schema,
  initialStatus,
  isWaiting,
}: {
  queryKey: QueryKey;
  url: string;
  eventsUrl: string;
  schema: z.ZodType<Status>;
  initialStatus: Status;
  isWaiting: (status: Status) => boolean;
}): StatusPoll<Status> {
  const queryClient = useQueryClient();
  // The status as last rendered decides whether the stream is open, so the query's own reads below
  // and the stream see the same one.
  const [isOpen, setIsOpen] = useState(() => isWaiting(initialStatus));
  const isConnected = useLiveUpdates({
    url: eventsUrl,
    isOpen,
    onStatus: handleStatus,
  });
  const { data, dataUpdatedAt } = useQuery({
    queryKey,
    queryFn: async ({ signal }) => {
      const answer = await fetchPolledStatus({ url, schema, signal });
      if (answer.kind === "busy") {
        return queryClient.getQueryData<Status>(queryKey) ?? initialStatus;
      }
      return answer.status;
    },
    initialData: initialStatus,
    // The status was just rendered or answered, so mounting should not ask again at once.
    staleTime: STATUS_POLL_INTERVAL_MS,
    refetchInterval: (query) => {
      const status = query.state.data;
      if (isConnected || status === undefined || !isWaiting(status)) {
        return false;
      }
      return STATUS_POLL_INTERVAL_MS;
    },
    refetchIntervalInBackground: false,
  });
  const status = data ?? initialStatus;
  const isStillWaiting = isWaiting(status);
  if (isStillWaiting !== isOpen) {
    setIsOpen(isStillWaiting);
  }

  function handleStatus(body: unknown) {
    const streamed = schema.parse(body);
    // A poll read before the change must not land after it. Cancelling puts the query back to what
    // it was before that poll, so the streamed status is set only once that is done.
    queryClient
      .cancelQueries({ queryKey })
      .then(() => queryClient.setQueryData(queryKey, streamed));
  }

  return { status, updatedAt: dataUpdatedAt };
}
