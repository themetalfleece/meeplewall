"use client";

import { use, useId } from "react";
import { CloseGameButton } from "@/components/GameSheet/CloseGameButton.component";
import { SHEET_HEIGHTS } from "@/components/GameSheet/GameSheet.constants";
import { useSheetIndex } from "@/components/GameSheet/GameSheet.hooks";
import { SheetHandle } from "@/components/GameSheet/SheetHandle.component";
import {
  ClosePaneContext,
  FailureToldContext,
  GameAwaitedContext,
  GameLoadingContext,
  useGamePane,
  useNavigationFailure,
} from "./CollectionSplit.hooks";
import styles from "./CollectionSplit.module.css";
import type { GamePaneProps } from "./CollectionSplit.types";
import { GameFailureNotice } from "./GameFailureNotice.component";
import { SplitDivider } from "./SplitDivider.component";

/**
 * The open game beside the collection: the divider, then the pane, which scrolls on its own below
 * the header and closes on Escape from anywhere on the page, except a text field or an Escape
 * something else took, or on the X in its corner. Below 1200 px it is a sheet over the collection, at the height the visit
 * keeps, under a handle that drags and steps it. It is busy while a game the visitor opened is
 * on its way, until the pane shows it, and dims only while the router navigates to it. A game
 * opened from the pane that could not be loaded is told above the one it still shows.
 */
export function GamePane({ children, isOpening = false }: GamePaneProps) {
  const paneId = useId();
  const { paneRef, handleKeyDown, closeGame } = useGamePane();
  const isLoading = use(GameLoadingContext);
  const isAwaited = use(GameAwaitedContext);
  const failure = useNavigationFailure();
  const sheetIndex = useSheetIndex();
  const isToldAbove = isLoading && !isOpening && failure !== null;

  return (
    <>
      <SplitDivider paneId={paneId} paneRef={paneRef} />
      {/* biome-ignore lint/a11y/noStaticElementInteractions: Escape bubbles up from the controls inside the pane, which closes the game; the pane itself takes no input. */}
      <div
        ref={paneRef}
        id={paneId}
        className={styles.pane}
        data-open=""
        data-game-pane=""
        data-sheet-height={SHEET_HEIGHTS[sheetIndex]}
        aria-busy={isAwaited && failure === null ? true : undefined}
        // Dims the game still shown while the router navigates to another, and no longer; a pane
        // that holds only the skeleton has nothing to dim.
        data-game-navigating={
          isLoading && !isOpening && failure === null ? "" : undefined
        }
        onKeyDown={handleKeyDown}
      >
        <SheetHandle sheetRef={paneRef} sheetId={paneId} onClose={closeGame}>
          <CloseGameButton onClose={closeGame} />
        </SheetHandle>
        <ClosePaneContext value={closeGame}>
          {isToldAbove && (
            <GameFailureNotice failure={failure} isAlone={false} />
          )}
          <FailureToldContext value={isToldAbove}>
            {children}
          </FailureToldContext>
        </ClosePaneContext>
      </div>
    </>
  );
}
