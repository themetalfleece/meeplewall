"use client";

import { useLayoutEffect, useRef } from "react";
import styles from "./GameBoxViewer.module.css";
import type { BoxStillProps } from "./GameBoxViewer.types";

/**
 * The still of the box carried from the collection's 3D wall, filling the stage's square as the 3D
 * box will, which takes its place in one step. Decorative: the flat front under it, unseen, keeps
 * the cover's name.
 */
export function BoxStill({ picture }: BoxStillProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Before the paint, so the square is never empty.
  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (canvas === null) {
      return;
    }
    canvas.width = picture.width;
    canvas.height = picture.height;
    canvas.getContext("2d")?.drawImage(picture, 0, 0);
  }, [picture]);

  return (
    <div className={styles.still} aria-hidden="true">
      <canvas ref={canvasRef} className={styles.stillPicture} />
    </div>
  );
}
