/** Drawn frames skipped first, while the shaders compile. */
export const PROBE_SKIPPED_FRAMES = 10;
/** Drawn frames measured after the skipped ones. */
export const PROBE_MEASURED_FRAMES = 60;
/** A median frame time above this, in milliseconds, means the device is too slow for 3D. */
export const SLOW_FRAME_MS = 50;

/** The probe's finding once it has its frames. */
export type ProbeVerdict = "fast" | "slow";

/**
 * Judges whether a device draws the box smoothly enough: it skips the first
 * drawn frames, then takes the median time of the next ones. It is fed only
 * the time between two drawn frames of one waking spell, so a paused loop never
 * counts as a slow frame.
 */
export class FrameTimeProbe {
  readonly #frameTimes: number[] = [];
  #skipped = 0;
  #verdict: ProbeVerdict | null = null;

  /** True until the probe has every frame it needs. */
  get wantsFrames(): boolean {
    return this.#verdict === null;
  }

  get verdict(): ProbeVerdict | null {
    return this.#verdict;
  }

  /** Records one drawn frame's time. Returns the verdict on the frame that settles it, null otherwise. */
  record(frameMs: number): ProbeVerdict | null {
    if (this.#verdict !== null) return null;

    if (this.#skipped < PROBE_SKIPPED_FRAMES) {
      this.#skipped += 1;
      return null;
    }

    this.#frameTimes.push(frameMs);
    if (this.#frameTimes.length < PROBE_MEASURED_FRAMES) return null;

    this.#verdict = median(this.#frameTimes) > SLOW_FRAME_MS ? "slow" : "fast";
    return this.#verdict;
  }
}

/** The middle value, or the mean of the middle two. Expects at least one value. */
export function median(values: readonly number[]): number {
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  const upper = sorted[middle] ?? 0;
  if (sorted.length % 2 === 1) return upper;

  const lower = sorted[middle - 1] ?? upper;
  return (lower + upper) / 2;
}
