import { Suspense } from "react";
import { RouteNotFoundTracker } from "@/components/Analytics/RouteNotFoundTracker.component";
import { BackToCollectionLink } from "@/components/CollectionSplit/BackToCollectionLink.component";
import { GamePane } from "@/components/CollectionSplit/GamePane.component";
import { GameSettled } from "@/components/CollectionSplit/GameSettled.component";
import { ErrorFrame } from "@/components/ErrorPage/ErrorFrame.component";
import styles from "@/components/ErrorPage/ErrorPage.module.css";

const TITLE_ID = "game-not-found-title";

/**
 * A game the collection's pane cannot show: in the pane beside the collection, as a game is, so
 * the layout's one `main` holds it, with the way back to the collection.
 */
export default function CollectionGameNotFound() {
  return (
    <GamePane>
      <ErrorFrame frame="pane" titleId={TITLE_ID}>
        <h1
          id={TITLE_ID}
          className={styles.title}
          tabIndex={-1}
          // `PANE_TITLE_ATTRIBUTE`, which a collection's pane brings into view as it opens.
          data-pane-title=""
        >
          Game not found
        </h1>
        <p className={styles.text}>That game is not here.</p>
        <Suspense fallback={null}>
          <BackToCollectionLink />
        </Suspense>
        <GameSettled />
        <RouteNotFoundTracker />
      </ErrorFrame>
    </GamePane>
  );
}
