import {
  type Ref,
  type RefObject,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { mountGameBox } from "../scene/mountGameBox.js";
import type {
  GameBoxFailure,
  GameBoxHandle,
  GameBoxInput,
  GameBoxOptions,
  GameBoxStepper,
} from "../types.js";

/** Reports a failure and its cause through the caller's `onFailure`, the first time only. */
function reportFailure({
  reason,
  cause,
  reported,
  options,
}: {
  reason: GameBoxFailure;
  cause: unknown;
  reported: RefObject<boolean>;
  options: GameBoxOptions | undefined;
}): void {
  if (reported.current) return;

  reported.current = true;
  options?.onFailure?.(reason, cause);
}

/**
 * The options the renderer is mounted with: the caller's, with every failure the
 * renderer reports itself passed through the same once-only guard as
 * `"scene-failed"`, so a later failure of a mounted box (a `"scene-failed"`
 * after a `"context-lost"`) never reaches `onFailure`.
 */
function mountOptions({
  options,
  reported,
}: {
  options: GameBoxOptions | undefined;
  reported: RefObject<boolean>;
}): GameBoxOptions {
  return {
    ...options,
    onFailure: (reason, cause) =>
      reportFailure({ reason, cause, reported, options }),
  };
}

/**
 * Runs `mount` after the browser has painted the commit that scheduled it: the
 * next animation frame runs before that paint, so the task it queues runs
 * after it. Returns a function that cancels whichever is still pending.
 */
function afterNextPaint(mount: () => void): () => void {
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const frame = requestAnimationFrame(() => {
    timeout = setTimeout(mount, 0);
  });

  return () => {
    cancelAnimationFrame(frame);
    clearTimeout(timeout);
  };
}

/**
 * Mounts the renderer into the returned container ref once, then pushes each
 * new `game` through `update` so the WebGL context survives prop changes. The
 * mount waits until the browser has painted the commit that rendered the
 * container, so building the scene never holds up the paint of the
 * interaction that showed the box; it mounts the latest `game`, and an unmount
 * before then mounts nothing. A game the scene cannot lay out, on mount or on
 * update, is reported as `"scene-failed"` through `onFailure`, with the thrown
 * error as its cause, instead of throwing, which would take the page down with
 * it; the box is then torn down. Only the first failure of a mounted component
 * reaches `onFailure`, so a strict-mode remount does not report it twice.
 * `ref` reaches the mounted box's view steps; a step before the box mounts, or
 * after it is torn down, does nothing.
 */
export function useGameBox({
  game,
  options,
  ref,
}: {
  game: GameBoxInput;
  options: GameBoxOptions | undefined;
  ref: Ref<GameBoxStepper> | undefined;
}): RefObject<HTMLDivElement | null> {
  const containerRef = useRef<HTMLDivElement>(null);
  const handleRef = useRef<GameBoxHandle | null>(null);
  const latestGameRef = useRef(game);
  const failedRef = useRef(false);
  const [initial] = useState(() =>
    mountOptions({ options, reported: failedRef })
  );

  useImperativeHandle(
    ref,
    () => ({
      step: (action) => handleRef.current?.step(action),
      restartSwing: () => handleRef.current?.restartSwing(),
    }),
    []
  );

  useEffect(() => {
    const element = containerRef.current;
    if (!element) return;

    let handle: GameBoxHandle | null = null;
    const cancelMount = afterNextPaint(() => {
      try {
        handle = mountGameBox({
          element,
          game: latestGameRef.current,
          options: initial,
        });
      } catch (error) {
        // The scene frees its canvas and context before it throws.
        initial.onFailure?.("scene-failed", error);
        return;
      }
      handleRef.current = handle;
    });

    return () => {
      cancelMount();
      handle?.unmount();
      handleRef.current = null;
    };
  }, [initial]);

  useEffect(() => {
    latestGameRef.current = game;
    const handle = handleRef.current;
    if (handle === null) return;

    try {
      handle.update(game);
    } catch (error) {
      handle.unmount();
      handleRef.current = null;
      initial.onFailure?.("scene-failed", error);
    }
  }, [game, initial]);

  return containerRef;
}
