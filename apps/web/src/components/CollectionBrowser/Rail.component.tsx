"use client";

import { SearchIcon, SlidersHorizontalIcon } from "@meeplewall/ui/Icon";
import { Button } from "@meeplewall/ui/molecules/Button";
import { TextInput } from "@meeplewall/ui/molecules/TextInput";
import { clsx } from "clsx";
import {
  hasSearchOrFilter,
  withoutSearchOrFilter,
} from "@/lib/collection/collection-state";
import { useIsNarrowScreen } from "@/lib/display/narrow-screen";
import { routes } from "@/lib/navigation/route-params";
import { RAIL_IDS } from "./CollectionBrowser.constants";
import {
  countFilters,
  filterOpenerLabel,
  isShelfListed,
  knownPicks,
} from "./CollectionBrowser.data";
import { useFilterDialog, useTagDialog } from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { RailProps } from "./CollectionBrowser.types";
import { FilterControls } from "./FilterControls.component";
import { FilterDialog } from "./FilterDialog.component";
import { ShelfCheck } from "./ShelfCheck.component";
import { TagDialog } from "./TagDialog.component";

const SEARCH_LABEL = "Search names and tags";

/** Short enough for the narrowest phone's field, whose label the stylesheet hides. */
const SEARCH_PLACEHOLDER = "Search";

/**
 * The collection's rail: a check per shelf that holds games, with its count, the search, and the
 * sort and filters (`FilterControls`). Every control changes the list as it moves, so nothing is
 * submitted; Enter in the search only writes the address at once. "Clear filters" stands over the
 * search, in reach as the rail scrolls. Below 768 px the search and a "Filter" button, which says
 * how many are set, stay at the window's top as the games scroll, and the button opens the sort
 * and filters in a dialog (`FilterDialog`); "Clear filters" is in its foot there.
 */
export function Rail({
  username,
  query,
  shelves,
  tags,
  gameCount,
  isInteractive,
  searchRef,
  handlers,
}: RailProps) {
  const isNarrow = useIsNarrowScreen();
  const filterDialog = useFilterDialog({ isNarrow });
  const tagDialog = useTagDialog({ fallbackRef: filterDialog.openerRef });
  const hasFilter = hasSearchOrFilter(query);
  const listedShelves = shelves.filter((shelf) =>
    isShelfListed({ shelf, chosen: query.shelves })
  );
  const picked = knownPicks({ picked: query.tags, tags });
  const filterCount = countFilters({ ...query, tags: picked });
  const controls = (
    <FilterControls
      query={query}
      tags={tags}
      picked={picked}
      isInteractive={isInteractive}
      handlers={handlers}
      tagOpenerRef={tagDialog.openerRef}
      onOpenTags={tagDialog.handleOpen}
    />
  );

  return (
    <search className={styles.rail} aria-label="Shelves, search and filters">
      <div className={styles.controls}>
        <fieldset
          className={styles.shelves}
          tabIndex={-1}
          aria-describedby={RAIL_IDS.shelvesHint}
        >
          <legend className={styles.legend}>Shelves</legend>
          <p className={styles.hint} id={RAIL_IDS.shelvesHint}>
            With none ticked, every game shows.
          </p>
          <ul className={styles.shelfList}>
            {listedShelves.map((shelf) => (
              <ShelfCheck
                key={shelf.shelf}
                shelf={shelf}
                isChecked={query.shelves.includes(shelf.shelf)}
                onToggle={handlers.handleShelfToggle}
              />
            ))}
          </ul>
        </fieldset>
        <div className={styles.filtersHead}>
          <p className={styles.filtersTitle}>Filters</p>
          {username === null ? (
            <Button className={styles.clearIdle} size="sm">
              Clear filters
            </Button>
          ) : (
            <Button
              className={clsx(!hasFilter && styles.clearIdle)}
              href={routes.collectionState({
                username,
                query: withoutSearchOrFilter(query),
              })}
              onClick={handlers.handleClearFilters}
              size="sm"
            >
              Clear filters
            </Button>
          )}
        </div>
        <div className={styles.searchBar} data-pinned-bar="">
          <TextInput
            ref={searchRef}
            className={styles.search}
            id={RAIL_IDS.search}
            type="search"
            label={SEARCH_LABEL}
            icon={<SearchIcon size={18} />}
            placeholder={SEARCH_PLACEHOLDER}
            value={query.search}
            onChange={handlers.handleSearchChange}
            onClear={handlers.handleSearchClear}
            onKeyDown={handlers.handleSearchKeyDown}
            enterKeyHint="search"
            autoComplete="off"
            spellCheck={false}
          />
          {/*
           * On Android, Chromium looks for the next field as one is focused, before the keyboard
           * shows. It stops at a submit button; past this one it would lay out dozens of games
           * not yet drawn. With no form around it, the type does nothing else.
           */}
          <Button
            ref={filterDialog.openerRef}
            type="submit"
            className={styles.filterOpener}
            appearance="secondary"
            aria-haspopup="dialog"
            aria-label={filterOpenerLabel(filterCount)}
            onClick={filterDialog.handleOpen}
          >
            <SlidersHorizontalIcon size={18} aria-hidden="true" />
            Filter
            {filterCount > 0 && (
              <span className={styles.filterCount}>{filterCount}</span>
            )}
          </Button>
        </div>
        {isNarrow ? (
          <FilterDialog
            dialogRef={filterDialog.dialogRef}
            username={username}
            query={query}
            gameCount={gameCount}
            onClearFilters={handlers.handleClearFilters}
            onClose={filterDialog.handleClose}
            onClosed={filterDialog.handleClosed}
          >
            {controls}
          </FilterDialog>
        ) : (
          <div
            ref={filterDialog.inlineRef}
            className={styles.filters}
            tabIndex={-1}
          >
            {controls}
          </div>
        )}
        {tags !== null && (
          <TagDialog
            dialogRef={tagDialog.dialogRef}
            tags={tags}
            picked={picked}
            gameCount={gameCount ?? 0}
            onToggle={handlers.handleTagToggle}
            onClose={tagDialog.handleClose}
            onClosed={tagDialog.handleClosed}
          />
        )}
      </div>
    </search>
  );
}
