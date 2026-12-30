"use client";

import { useRef } from "react";
import { SPLIT_IDS } from "@/components/CollectionSplit/CollectionSplit.constants";
import {
  useIsGameRoute,
  useOpenEntry,
  useOpenGameId,
} from "@/components/CollectionSplit/CollectionSplit.hooks";
import { CollectionView } from "@/components/CollectionViews/CollectionView.component";
import { ViewSkeleton } from "@/components/CollectionViews/ViewSkeleton.component";
import { CollectionWall } from "@/components/CollectionWall/CollectionWall.component";
import { wallLayoutKeyOf } from "@/components/CollectionWall/CollectionWall.data";
import {
  useCollectionWall,
  useRedrawOnResize,
} from "@/components/CollectionWall/CollectionWall.hooks";
import { WallSwitch } from "@/components/CollectionWall/WallSwitch.component";
import { withoutSearchOrFilter } from "@/lib/collection/collection-state";
import { useIsHydrated } from "@/lib/display/hydration";
import { externalLinks } from "@/lib/navigation/external-links";
import { routes } from "@/lib/navigation/route-params";
import { describeGameCount, railShelvesOf } from "./CollectionBrowser.data";
import {
  useCollectionBrowser,
  useReloadPlace,
} from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { CollectionBrowserProps } from "./CollectionBrowser.types";
import { CopyLink } from "./CopyLink.component";
import { EmptyState } from "./EmptyState.component";
import { Rail } from "./Rail.component";
import { ViewOnBgg } from "./ViewOnBgg.component";
import { ViewPicker } from "./ViewPicker.component";

/**
 * A user's collection with its rail: the heading and count, the rail's shelves, search, sort and
 * filters, the view picker with the view's one switch between 3D boxes and flat covers, and the
 * games they leave in the picked view, or the message for none.
 * The server renders it in the state the address names; in the browser it orders and filters the
 * whole list it was sent as the visitor changes the rail or the view, and the address and a polite
 * count follow (`useCollectionBrowser`). While nothing is stored it shows the view's skeleton, and
 * `children` (the sync's status line) tells why. With a game open beside it, its title steps down
 * to a second-level heading under the game's own, the game's entry is marked, the view keeps the
 * entry in sight and takes focus back when the game closes (`useOpenEntry`), and the view's 3D
 * switch and its line hide in their room, so the open box's own are the only ones on the page.
 */
export function CollectionBrowser({
  username,
  shelves,
  items,
  tags,
  children,
}: CollectionBrowserProps) {
  const viewRef = useRef<HTMLElement>(null);
  const {
    query,
    shownQuery,
    entries,
    tagCounts,
    scale,
    emptyState,
    announcement,
    handleViewPick,
    searchRef,
    handlers,
  } = useCollectionBrowser({ items, tags, viewRef });
  const isHydrated = useIsHydrated();
  const openGameId = useOpenGameId();
  const isGameRoute = useIsGameRoute();
  const wall = useCollectionWall({ hasEntries: entries.length > 0 });
  useReloadPlace({ viewRef, openGameId, items });
  useOpenEntry({ openGameId, viewRef });
  useRedrawOnResize({ elementRef: viewRef, redraw: wall.redraw });
  const Title = isGameRoute ? "h2" : "h1";

  return (
    <>
      <header className={styles.header}>
        <Title id={SPLIT_IDS.title} className={styles.title}>
          {username}&rsquo;s collection
        </Title>
        <CopyLink path={routes.collection(username)} />
        <ViewOnBgg href={externalLinks.bggCollection(username)} />
        {items !== null && (
          <p className={styles.count}>{describeGameCount(entries.length)}</p>
        )}
      </header>
      {children}
      <div className={styles.layout}>
        <Rail
          username={username}
          query={query}
          shelves={railShelvesOf({ shelves, isStored: items !== null })}
          tags={tagCounts}
          gameCount={items === null ? null : entries.length}
          isInteractive={isHydrated}
          searchRef={searchRef}
          handlers={handlers}
        />
        <section
          ref={viewRef}
          id={SPLIT_IDS.view}
          className={styles.view}
          aria-labelledby={SPLIT_IDS.title}
          tabIndex={-1}
        >
          <div className={styles.viewBar}>
            <ViewPicker
              username={username}
              query={query}
              onPick={handleViewPick}
            />
            <div className={styles.wallSwitch} data-game-open={isGameRoute}>
              <WallSwitch wall={wall} />
            </div>
          </div>
          {items === null && <ViewSkeleton />}
          {emptyState !== null && (
            <EmptyState
              kind={emptyState}
              username={username}
              clearHref={routes.collectionState({
                username,
                query: withoutSearchOrFilter(query),
              })}
              onClear={handlers.handleClearFilters}
            />
          )}
          {entries.length > 0 && (
            <CollectionWall
              wall={wall}
              layoutKey={wallLayoutKeyOf({ query: shownQuery, entries })}
            >
              <CollectionView
                username={username}
                query={shownQuery}
                entries={entries}
                scale={scale}
                openGameId={openGameId}
              />
            </CollectionWall>
          )}
        </section>
      </div>
      <p className={styles.liveRegion} role="status">
        <span key={announcement.key}>{announcement.text}</span>
      </p>
    </>
  );
}
