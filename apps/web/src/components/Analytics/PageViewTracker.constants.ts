/** The path a not-found page's view reports, whatever address it answered. */
export const NOT_FOUND_ROUTE = "/[unmatched]";

/** The views held until Umami's tracker has loaded; any past these are dropped. */
export const MAX_QUEUED_PAGE_VIEWS = 20;

/** The attribute of the hidden mark a not-found page renders (`RouteNotFoundTracker`). */
export const NOT_FOUND_MARK_ATTRIBUTE = "data-route-not-found";
