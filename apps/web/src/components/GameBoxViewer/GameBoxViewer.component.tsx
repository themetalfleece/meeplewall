"use client";

import { clsx } from "clsx";
import { BoxLine } from "./BoxLine.component";
import { BoxStill } from "./BoxStill.component";
import { BoxSwitch } from "./BoxSwitch.component";
import { BoxTurns } from "./BoxTurns.component";
import { FlatBox } from "./FlatBox.component";
import { ESTIMATED_SIZE_NOTE } from "./GameBoxViewer.constants";
import { useGameBoxViewer } from "./GameBoxViewer.hooks";
import styles from "./GameBoxViewer.module.css";
import type { GameBoxViewerProps } from "./GameBoxViewer.types";
import { LineSizers } from "./LineSizers.component";

/**
 * The game's box: the flat cover, rendered on the server, and the 3D box swapped in over it in the
 * same square once the device check allows. A game opened from another page of the site never shows
 * the flat cover first: until its 3D box draws, the square holds the still of the box carried from
 * the collection, or a spinner where there is none; the flat cover shows where 3D will not. A switch under it moves between the two, buttons beside
 * the switch turn, tilt, zoom and reset the 3D box while it shows, and a line says why the box is
 * flat when the device, a lost WebGL context or a failure decided it, or that 3D is loading and
 * then ready, at once after the visitor asked for it and after a second when the check chose it.
 * three.js is most of the game page's JavaScript, so it loads in its own chunks, in the browser
 * only, and only once the device check has chosen 3D; the flat view stays shown meanwhile. The
 * line's room is held under the square from the server render on, as tall as the longest line, so
 * the front never moves or sits under it, and a larger text size makes the stage taller rather
 * than the front smaller; the 3D box covers the square alone, so the line is hidden while it
 * shows and only announced. The line speaks only once the visitor has pressed the switch or a
 * fallback has moved focus to it: before that, the device check's verdict is set without a live
 * change. The switch's row is held before the check, the switch as wide as its
 * longest label and the buttons' room at their size, so the row wraps the same way whichever
 * shows. At 820 px or less the row is icons that share its width, so it is one row at any width.
 * The note on an estimated size has its own room under the row, held for a measured size too, so
 * the page's skeleton stands as tall as either. The unseen lines, labels and note that hold those
 * rooms are drawn by the stylesheet, so the page's text, which a crawler reads, carries none of
 * their words. A box with no size can only be flat, so it has no switch and holds no room for it
 * or its line. The box mounts in 3D only once the sheet or the box that brought it has come to
 * rest (`useRestedStage`), and under forced colours it stays flat with neither switch nor line.
 */
export function GameBoxViewer(props: GameBoxViewerProps) {
  const { box, name, year } = props;
  const viewer = useGameBoxViewer({
    ...props,
    // clsx narrows the module class, typed as possibly undefined, to a string.
    focusClassName: clsx(styles.canvasFocus),
  });
  const { GameBox } = viewer;

  return (
    <div ref={viewer.viewerRef} className={styles.viewer}>
      <div
        ref={viewer.stageRef}
        className={styles.stage}
        // `BOX_DRAWING_ATTRIBUTE`: tells the collection's wall under a sheet that the 3D scene
        // is mounted, so its frame times are shared.
        data-box-drawing={viewer.isDrawing ? "" : undefined}
        // `BOX_STAGE_ATTRIBUTE` and `BOX_SQUARE_ATTRIBUTE`: where a box travelling from the
        // collection lands, and hands over to.
        data-box-stage={props.bggId}
      >
        <div
          className={styles.square}
          data-box-square=""
          data-awaiting={viewer.awaiting}
        >
          <FlatBox
            name={name}
            year={year}
            front={viewer.front}
            aspect={box.frontAspect}
            cardTokens={viewer.cardTokens}
            covered={viewer.game !== null && viewer.revealed}
          />
          {viewer.awaiting === "still" && viewer.still !== null && (
            <BoxStill picture={viewer.still} />
          )}
          {viewer.awaiting === "spinner" && (
            <span className={styles.spinner} aria-hidden="true" />
          )}
          {/* Inert until it shows, so the canvas takes no focus while it is invisible. */}
          <div
            ref={viewer.boxRef}
            className={styles.box}
            inert={!viewer.revealed}
          >
            {GameBox !== null && viewer.game !== null && (
              <GameBox
                key={viewer.mountKey}
                ref={viewer.stepperRef}
                game={viewer.game}
                options={viewer.options}
                className={clsx(
                  styles.canvas,
                  viewer.revealed && styles.revealed
                )}
              />
            )}
          </div>
        </div>
        <div className={styles.lineRoom}>
          {box.size !== null && <LineSizers />}
          {/* The same line in one of two places in the same cell: set quietly until the visitor
              presses the switch or a fallback moves focus to it, then in the live region, which is in the page from the start so
              its first answer is announced. */}
          <p
            className={clsx(styles.line, viewer.revealed && styles.lineCovered)}
          >
            {viewer.line !== null && !viewer.isLineAnnounced && (
              <BoxLine line={viewer.line} />
            )}
          </p>
          <p
            className={clsx(styles.line, viewer.revealed && styles.lineCovered)}
            role="status"
          >
            {viewer.line !== null && viewer.isLineAnnounced && (
              <BoxLine line={viewer.line} />
            )}
          </p>
        </div>
      </div>
      {box.size !== null && (
        <div className={styles.controls}>
          <BoxSwitch
            label={viewer.switchLabel}
            switchRef={viewer.switchRef}
            onPress={viewer.handleSwitch}
          />
          <BoxTurns
            shown={viewer.turnsShown}
            roomRef={viewer.turnsRoomRef}
            onStep={viewer.handleStep}
            onFocusDropped={viewer.handleTurnsFocusDropped}
          />
        </div>
      )}
      <div className={styles.noteRoom}>
        <span className={styles.noteSizer} aria-hidden="true" />
        {box.sizeEstimated && (
          <p className={styles.note}>{ESTIMATED_SIZE_NOTE}</p>
        )}
      </div>
    </div>
  );
}
