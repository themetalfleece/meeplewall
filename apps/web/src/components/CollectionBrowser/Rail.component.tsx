import {
  ArrowDownNarrowWideIcon,
  ArrowDownWideNarrowIcon,
} from "@meeplewall/ui/Icon";
import { Button } from "@meeplewall/ui/molecules/Button";
import { ChoiceGroup } from "@meeplewall/ui/molecules/ChoiceGroup";
import { RangeSlider } from "@meeplewall/ui/molecules/RangeSlider";
import { Select } from "@meeplewall/ui/molecules/Select";
import { TextInput } from "@meeplewall/ui/molecules/TextInput";
import { clsx } from "clsx";
import {
  hasSearchOrFilter,
  WEIGHT_SCALE,
  withoutSearchOrFilter,
} from "@/lib/collection/collection-state";
import { routes } from "@/lib/navigation/route-params";
import {
  ANY_PLAY_TIME,
  ANY_RATING,
  PLAY_TIME_OPTIONS,
  PLAYER_OPTIONS,
  RAIL_IDS,
  RATING_OPTIONS,
  SORT_OPTIONS,
} from "./CollectionBrowser.constants";
import {
  describeRange,
  filtersToggleLabel,
  formatScaleValue,
  isShelfListed,
  knownPicks,
  playersValue,
  sliderRange,
} from "./CollectionBrowser.data";
import styles from "./CollectionBrowser.module.css";
import type { RailProps } from "./CollectionBrowser.types";
import { ShelfCheck } from "./ShelfCheck.component";
import { TagFilter } from "./TagFilter.component";

function weightText({ thumb, value }: { thumb: "min" | "max"; value: number }) {
  const end = thumb === "min" ? "from" : "to";
  return `weight ${end} ${formatScaleValue(value)}`;
}

/**
 * The collection's rail: a check per shelf that holds games, with its count, the search, the sort and its
 * direction, and the filters: players, optimal players, play time, weight, rating and tag. Every control changes the list as it moves,
 * so nothing is submitted; Enter in the search only writes the address at once. A filter that is set is
 * drawn apart from one left at "Any", and "Clear filters" stands over the search, in reach as the rail scrolls. Below 768 px the sort and filters fold behind a "Sort and
 * filter" button, which says how many are set, open from the start when the address sets one of them.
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
  filters,
}: RailProps) {
  const hasFilter = hasSearchOrFilter(query);
  const listedShelves = shelves.filter((shelf) =>
    isShelfListed({ shelf, chosen: query.shelves })
  );
  const picked = knownPicks({ picked: query.tags, tags });
  const isAscending = query.direction === "asc";
  const directionLabel = isAscending ? "Ascending" : "Descending";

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
        <TextInput
          ref={searchRef}
          id={RAIL_IDS.search}
          type="search"
          label="Search names and tags"
          value={query.search}
          onChange={handlers.handleSearchChange}
          onKeyDown={handlers.handleSearchKeyDown}
          enterKeyHint="search"
          autoComplete="off"
          spellCheck={false}
        />
        <Button
          className={styles.filtersToggle}
          appearance="secondary"
          aria-expanded={filters.isOpen}
          aria-controls={RAIL_IDS.filters}
          onClick={filters.handleToggle}
        >
          {filtersToggleLabel({ ...query, tags: picked })}
        </Button>
        <div
          className={styles.filters}
          id={RAIL_IDS.filters}
          data-open={filters.isOpen ? "true" : "false"}
        >
          <div className={styles.sort}>
            <Select
              id={RAIL_IDS.sort}
              label="Sort by"
              options={SORT_OPTIONS}
              value={query.sort}
              onChange={handlers.handleSortChange}
            />
            <Button
              className={styles.direction}
              appearance="secondary"
              aria-label={`Sort direction: ${directionLabel}`}
              title={directionLabel}
              onClick={handlers.handleDirectionClick}
            >
              {isAscending ? (
                <ArrowDownNarrowWideIcon size={20} />
              ) : (
                <ArrowDownWideNarrowIcon size={20} />
              )}
            </Button>
          </div>
          <ChoiceGroup
            id={RAIL_IDS.players}
            label="Players"
            choices={PLAYER_OPTIONS}
            value={playersValue(query.players)}
            onChange={handlers.handlePlayersChange}
            isSet={query.players !== null}
          />
          <ChoiceGroup
            id={RAIL_IDS.optimalPlayers}
            label="Optimal players"
            choices={PLAYER_OPTIONS}
            value={playersValue(query.optimalPlayers)}
            onChange={handlers.handleOptimalPlayersChange}
            isSet={query.optimalPlayers !== null}
          />
          <Select
            id={RAIL_IDS.playTime}
            label="Play time"
            options={PLAY_TIME_OPTIONS}
            value={query.playTime ?? ANY_PLAY_TIME}
            onChange={handlers.handlePlayTimeChange}
            isSet={query.playTime !== null}
          />
          <RangeSlider
            id={RAIL_IDS.weight}
            label="Weight"
            summary={describeRange(query.weight)}
            min={WEIGHT_SCALE.min}
            max={WEIGHT_SCALE.max}
            step={0.5}
            value={sliderRange({ filter: query.weight, scale: WEIGHT_SCALE })}
            onValueChange={handlers.handleWeightChange}
            thumbLabels={{ min: "Lowest weight", max: "Highest weight" }}
            valueText={weightText}
            isSet={query.weight !== null}
            disabled={!isInteractive}
          />
          <div className={styles.rating}>
            <ChoiceGroup
              id={RAIL_IDS.rating}
              label="Rating"
              choices={RATING_OPTIONS}
              value={query.rating === null ? ANY_RATING : String(query.rating)}
              onChange={handlers.handleRatingChange}
              isSet={query.rating !== null}
              aria-describedby={RAIL_IDS.ratingHint}
            />
            <p className={styles.hint} id={RAIL_IDS.ratingHint}>
              The owner's own rating where they gave one, else BGG's average.
            </p>
          </div>
          {tags !== null && (
            <TagFilter
              tags={tags}
              picked={picked}
              gameCount={gameCount}
              onToggle={handlers.handleTagToggle}
              onOpen={filters.open}
            />
          )}
        </div>
      </div>
    </search>
  );
}
