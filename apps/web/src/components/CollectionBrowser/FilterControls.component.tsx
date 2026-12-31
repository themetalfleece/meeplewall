import {
  ArrowDownWideNarrowIcon,
  ArrowUpWideNarrowIcon,
} from "@meeplewall/ui/Icon";
import { Button } from "@meeplewall/ui/molecules/Button";
import { ChoiceGroup } from "@meeplewall/ui/molecules/ChoiceGroup";
import { RangeSlider } from "@meeplewall/ui/molecules/RangeSlider";
import { Select } from "@meeplewall/ui/molecules/Select";
import { WEIGHT_SCALE } from "@/lib/collection/collection-state";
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
  formatScaleValue,
  playersValue,
  sliderRange,
} from "./CollectionBrowser.data";
import styles from "./CollectionBrowser.module.css";
import type { FilterControlsProps } from "./CollectionBrowser.types";
import { TagFilter } from "./TagFilter.component";

function weightText({ thumb, value }: { thumb: "min" | "max"; value: number }) {
  const end = thumb === "min" ? "from" : "to";
  return `weight ${end} ${formatScaleValue(value)}`;
}

/**
 * The sort and its direction, and the filters: players, optimal players, play time, weight, rating
 * and tag. Each changes the list as it moves, so nothing is submitted. A filter that is set is
 * drawn apart from one left at "Any". The direction's arrow points up for ascending and down for
 * descending, its lines staying as they are.
 */
export function FilterControls({
  query,
  tags,
  picked,
  isInteractive,
  handlers,
  tagOpenerRef,
  onOpenTags,
}: FilterControlsProps) {
  const isAscending = query.direction === "asc";
  const directionLabel = isAscending ? "Ascending" : "Descending";

  return (
    <>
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
            <ArrowUpWideNarrowIcon size={20} />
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
          onToggle={handlers.handleTagToggle}
          openerRef={tagOpenerRef}
          onOpen={onOpenTags}
        />
      )}
    </>
  );
}
