import { useEffect, useEffectEvent } from "react";

/** How long a page waits for covers with none arriving before it stops asking. */
export const COVERS_WAIT_MS = 600_000;

/**
 * Calls `onGiveUp` once `COVERS_WAIT_MS` passed with the count of missing covers unchanged, so a
 * stopped image processor keeps no page asking for good. A hidden tab that shows starts the wait
 * over and calls `onStartOver`, since covers may have come meanwhile.
 */
export function useCoversWait({
  coversPending,
  onGiveUp,
  onStartOver,
}: {
  coversPending: number;
  onGiveUp: () => void;
  onStartOver: () => void;
}): void {
  const handleGiveUp = useEffectEvent(onGiveUp);
  const handleStartOver = useEffectEvent(onStartOver);

  useEffect(() => {
    if (coversPending === 0) {
      return;
    }
    let giveUp = setTimeout(() => handleGiveUp(), COVERS_WAIT_MS);

    function handleVisibility() {
      if (document.visibilityState === "visible") {
        clearTimeout(giveUp);
        giveUp = setTimeout(() => handleGiveUp(), COVERS_WAIT_MS);
        handleStartOver();
      }
    }

    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      clearTimeout(giveUp);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [coversPending]);
}
