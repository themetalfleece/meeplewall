/** Maps linear progress from 0 to 1 onto eased progress. */
export type Easing = (progress: number) => number;

const NEWTON_ITERATIONS = 8;
const BISECTION_ITERATIONS = 24;
const PRECISION = 1e-6;

/**
 * The CSS `cubic-bezier()` timing function with control points (x1, y1) and
 * (x2, y2). Progress outside 0 to 1 is clamped.
 */
export function cubicBezier({
  x1,
  y1,
  x2,
  y2,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}): Easing {
  /** Finds the curve parameter whose x is `x`: Newton first, bisection when the slope is flat. */
  const parameterFor = (x: number): number => {
    let parameter = x;
    for (let step = 0; step < NEWTON_ITERATIONS; step += 1) {
      const error = bezierAxis({ first: x1, second: x2, parameter }) - x;
      if (Math.abs(error) < PRECISION) return parameter;

      const gradient = bezierSlope({ first: x1, second: x2, parameter });
      if (Math.abs(gradient) < PRECISION) break;

      parameter -= error / gradient;
    }

    let low = 0;
    let high = 1;
    parameter = x;
    for (let step = 0; step < BISECTION_ITERATIONS; step += 1) {
      const value = bezierAxis({ first: x1, second: x2, parameter });
      if (Math.abs(value - x) < PRECISION) return parameter;

      if (value < x) low = parameter;
      else high = parameter;
      parameter = (low + high) / 2;
    }
    return parameter;
  };

  return (progress) => {
    if (progress <= 0) return 0;
    if (progress >= 1) return 1;

    return bezierAxis({
      first: y1,
      second: y2,
      parameter: parameterFor(progress),
    });
  };
}

interface BezierAxis {
  /** The first control point's coordinate on this axis. */
  first: number;
  /** The second control point's coordinate on this axis. */
  second: number;
  parameter: number;
}

/** One coordinate of a cubic Bézier from (0, 0) to (1, 1). */
function bezierAxis({ first, second, parameter }: BezierAxis): number {
  const inverse = 1 - parameter;
  return (
    3 * inverse * inverse * parameter * first +
    3 * inverse * parameter * parameter * second +
    parameter * parameter * parameter
  );
}

/** The derivative of `bezierAxis` by the curve parameter. */
function bezierSlope({ first, second, parameter }: BezierAxis): number {
  const inverse = 1 - parameter;
  return (
    3 * inverse * inverse * first +
    6 * inverse * parameter * (second - first) +
    3 * parameter * parameter * (1 - second)
  );
}

/** The interface's one easing curve, `--ds-ease` in `@meeplewall/ui`'s tokens. */
export const EASE = cubicBezier({ x1: 0.2, y1: 0, x2: 0, y2: 1 });
