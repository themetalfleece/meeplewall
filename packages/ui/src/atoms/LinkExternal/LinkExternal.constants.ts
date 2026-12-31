/** What every link to another site carries: a new tab, told nothing of the page it came from. */
export const NEW_TAB_ATTRIBUTES = {
  target: "_blank",
  rel: "noopener noreferrer",
} as const;

/** What a link that opens a new tab adds to its name, for a screen reader. */
export const NEW_TAB_NOTE = "(opens in a new tab)";
