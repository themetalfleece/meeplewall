"use client";

import { CollectionGamePageSkeleton } from "./CollectionGamePageSkeleton.component";
import { describeLoading, splitStyle } from "./CollectionSplit.data";
import {
  CancelOpeningContext,
  ForgetOpeningContext,
  GameArrivedContext,
  GameAwaitedContext,
  GameLoadingContext,
  useCollectionLinks,
  useNavigationFailure,
  useSplitShare,
} from "./CollectionSplit.hooks";
import styles from "./CollectionSplit.module.css";
import type { CollectionSplitProps } from "./CollectionSplit.types";
import { GamePane } from "./GamePane.component";

/**
 * The collection with the route's page beside it. On the collection the page holds only an
 * unseen mark and the collection takes the frame. With a game open, from 1200 px the frame widens to the window, up to
 * 1600 px, and the collection's rail and view sit beside a divider and the game's pane, which
 * takes the share of the room beside the rail the device keeps; below 1200 px the game is a sheet
 * over the collection, which stays shown and usable behind it.
 * The stylesheet lays this out from the pane's open mark, so the server's HTML already has it.
 * While a game the visitor opened is on its way, until the pane shows it, the pane is busy and a
 * status line says so; one
 * opened from the collection with no game open shows its pane at once, as a sheet below 1200 px,
 * with the game page's skeleton, until the page arrives in the same commit that drops it, so the
 * travelling box lands on a real stage and waits there.
 * A game that could not be loaded leaves the collection as it is: the pane says why in the
 * skeleton's place, with a retry, and the status line says it too.
 */
export function CollectionSplit({ collection, pane }: CollectionSplitProps) {
  const share = useSplitShare();
  const loading = useCollectionLinks();
  const failure = useNavigationFailure();

  return (
    <div
      data-collection-split=""
      className={styles.split}
      style={share === null ? undefined : splitStyle(share)}
    >
      <CancelOpeningContext value={loading.cancel}>
        <div className={styles.collection}>{collection}</div>
        <ForgetOpeningContext value={loading.forget}>
          <GameArrivedContext value={loading.arrive}>
            <GameLoadingContext value={loading.isPending}>
              <GameAwaitedContext value={loading.isAwaited}>
                {pane}
                {loading.isOpening ? (
                  <GamePane isOpening={true}>
                    <CollectionGamePageSkeleton pathname={loading.pathname} />
                  </GamePane>
                ) : null}
              </GameAwaitedContext>
            </GameLoadingContext>
          </GameArrivedContext>
        </ForgetOpeningContext>
      </CancelOpeningContext>
      <p className={styles.status} role="status">
        {describeLoading({
          name: loading.name,
          failure: loading.isAwaited ? failure : null,
        })}
      </p>
    </div>
  );
}
