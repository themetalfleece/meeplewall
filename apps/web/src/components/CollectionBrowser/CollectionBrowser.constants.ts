import {
  COLLECTION_SORTS,
  COLLECTION_VIEWS,
  type CollectionSort,
  type CollectionView,
  PLAY_TIME_RANGES,
  type PlayTimeRange,
  RATING_MINIMUMS,
} from "@/lib/collection/collection-state";

/**
 * How long after the last keystroke, or the last move of a slider, the address is written and,
 * for typing, the count announced.
 */
export const SETTLE_DELAY_MS = 500;

/** How long the copy button says the link was copied. */
export const COPIED_SHOWN_MS = 2000;

const SORT_LABELS: Record<CollectionSort, string> = {
  name: "Name",
  year: "Year",
  rating: "BGG rating",
  "my-rating": "Owner's rating",
  weight: "Weight",
  time: "Play time",
};

/** The sort select's choices, in the order the address lists the sorts. */
export const SORT_OPTIONS = COLLECTION_SORTS.map((sort) => ({
  value: sort,
  label: SORT_LABELS[sort],
}));

/** The value of the player counts' "Any". */
export const ANY_PLAYERS = "";

/** The choices of the two player counts: any, 1 to 9, and 10 for 10 or more. */
export const PLAYER_OPTIONS = [
  { value: ANY_PLAYERS, label: "Any" },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((count) => ({
    value: String(count),
    label: String(count),
  })),
  { value: "10", label: "10+" },
];

/** The value of the play time select's "Any". */
export const ANY_PLAY_TIME = "";

const PLAY_TIME_LABELS: Record<PlayTimeRange, string> = {
  "0-30": "Up to 30 minutes",
  "30-60": "30 to 60 minutes",
  "60-120": "1 to 2 hours",
  "120-180": "2 to 3 hours",
  "180-": "Over 3 hours",
};

/** The play time select's choices: any, then each range from the shortest. */
export const PLAY_TIME_OPTIONS = [
  { value: ANY_PLAY_TIME, label: "Any" },
  ...PLAY_TIME_RANGES.map((range) => ({
    value: range,
    label: PLAY_TIME_LABELS[range],
  })),
];

/** The value of the rating's "Any". */
export const ANY_RATING = "";

/** The rating's choices: any, then each lowest rating as `"7.5+"`. */
export const RATING_OPTIONS = [
  { value: ANY_RATING, label: "Any" },
  ...RATING_MINIMUMS.map((minimum) => ({
    value: String(minimum),
    label: `${minimum}+`,
  })),
];

/** What the phone's dialog of the sort and the filters is called. */
export const FILTER_DIALOG_LABEL = "Sort and filter";

/** What the tag filter's dialog and its button are called. */
export const TAG_DIALOG_LABEL = "Select tags";

/** The ids the rail's controls take, one rail to a page. */
export const RAIL_IDS = {
  shelvesHint: "rail-shelves-hint",
  search: "rail-search",
  sort: "rail-sort",
  players: "rail-players",
  optimalPlayers: "rail-optimal-players",
  playTime: "rail-play-time",
  tags: "rail-tags",
  tagDialogTitle: "rail-tag-dialog-title",
  tagSearch: "rail-tag-search",
  weight: "rail-weight",
  rating: "rail-rating",
  ratingHint: "rail-rating-hint",
  filterDialogTitle: "rail-filter-dialog-title",
};

/**
 * localStorage key holding the view the visitor last picked, as the plain string `column`, `grid`
 * or `spine`, which a collection opened with no view in its address takes up.
 */
export const COLLECTION_VIEW_STORAGE_KEY = "meeplewall:collection-view";

/** Each view's name, as the picker shows it and the count announces it. */
export const VIEW_LABELS: Record<CollectionView, string> = {
  column: "Column",
  grid: "Grid",
  spine: "Spines",
};

/** The view picker's choices, in the order the address lists the views. */
export const VIEW_OPTIONS = COLLECTION_VIEWS.map((view) => ({
  view,
  label: VIEW_LABELS[view],
}));

/** What the X of the filters' and the tags' dialogs is called. */
export const CLOSE_DIALOG_LABEL = "Close";
