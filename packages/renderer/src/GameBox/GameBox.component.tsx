"use client";

import { useGameBox } from "./GameBox.hooks.js";
import type { GameBoxProps } from "./GameBox.types.js";

/** A game's 3D box, filling its container. */
export function GameBox({ game, options, className, ref }: GameBoxProps) {
  const containerRef = useGameBox({ game, options, ref });

  return <div ref={containerRef} className={className} />;
}
