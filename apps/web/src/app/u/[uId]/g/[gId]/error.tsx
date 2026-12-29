"use client";

import { Suspense } from "react";
import { BackToCollectionLink } from "@/components/CollectionSplit/BackToCollectionLink.component";
import { GamePane } from "@/components/CollectionSplit/GamePane.component";
import { GameSettled } from "@/components/CollectionSplit/GameSettled.component";
import { ErrorPage } from "@/components/ErrorPage/ErrorPage.component";
import { PANE_ERROR_TITLE } from "@/components/ErrorPage/ErrorPage.constants";
import type { ErrorBoundaryProps } from "@/components/ErrorPage/ErrorPage.types";

/**
 * A game that failed to render beside its collection: in the pane, as a game is, so the layout's
 * one `main` holds it and the collection stays beside it, with the way back to the collection in
 * the state the address names.
 */
export default function CollectionGameError({
  error,
  retry,
}: ErrorBoundaryProps) {
  return (
    <GamePane>
      <ErrorPage
        error={error}
        retry={retry}
        frame="pane"
        segment="collection-game"
        title={PANE_ERROR_TITLE}
        link={
          <Suspense fallback={null}>
            <BackToCollectionLink />
          </Suspense>
        }
      />
      <GameSettled />
    </GamePane>
  );
}
