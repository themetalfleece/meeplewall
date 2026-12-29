import { useEffect, useEffectEvent, useState } from "react";
import { openLiveConnection } from "@meeplewall/live-updates/connection";

/**
 * Follows one of the site's streams while `isOpen`, handing `onStatus` each status as parsed JSON,
 * not yet checked: a throw reads as a broken stream. Returns whether the stream delivers now, so
 * the caller falls back to asking while it does not: before the first message, while it reconnects,
 * after the server ended it for good, and in a browser without `EventSource`.
 */
export function useLiveUpdates({
  url,
  isOpen,
  onStatus,
}: {
  url: string;
  isOpen: boolean;
  onStatus: (status: unknown) => void;
}): boolean {
  const [isConnected, setIsConnected] = useState(false);
  const handleStatus = useEffectEvent(onStatus);

  useEffect(() => {
    if (!isOpen || typeof EventSource === "undefined") {
      return;
    }

    return openLiveConnection({
      url,
      onStatus: (status) => handleStatus(status),
      onConnected: (state) => setIsConnected(state.isConnected),
      createSource: (address) => new EventSource(address),
      document,
    });
  }, [url, isOpen]);

  return isConnected;
}
