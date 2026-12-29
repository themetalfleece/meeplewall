import { SITE_NAME } from "@/lib/config/brand";

/** The site's error page, shown in the root layout and by the global boundary that replaces it. */
export const SITE_ERROR_TITLE = "Something went wrong";
export const SITE_ERROR_TEXT = "This page could not be shown.";
/** The tab's title over the site's error page, in place of the failed page's own. */
export const SITE_ERROR_DOCUMENT_TITLE = `${SITE_ERROR_TITLE} | ${SITE_NAME}`;

/** The pane's error page, for a game that fails to render beside its collection. */
export const PANE_ERROR_TITLE = "This game could not be shown";
