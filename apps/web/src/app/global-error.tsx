"use client";

import { fontVariables } from "@meeplewall/ui/Theme/fonts";
import { ErrorPage } from "@/components/ErrorPage/ErrorPage.component";
import {
  SITE_ERROR_DOCUMENT_TITLE,
  SITE_ERROR_TEXT,
  SITE_ERROR_TITLE,
} from "@/components/ErrorPage/ErrorPage.constants";
import type { ErrorBoundaryProps } from "@/components/ErrorPage/ErrorPage.types";
import { RetryStatus } from "@/components/RetryStatus/RetryStatus.component";
import { SiteFooter } from "@/components/SiteFooter/SiteFooter.component";
import { routes } from "@/lib/navigation/route-params";

import "@meeplewall/ui/Theme/registry.css";
import "./globals.css";

/**
 * The root layout itself failed, so this page replaces the whole document: its own `html` and
 * `body`, the theme and fonts, the site's error page under the live region its retry speaks
 * through, and the footer with the BGG credit. The way home is a plain link, so it loads the root
 * layout afresh.
 */
export default function GlobalError({ error, retry }: ErrorBoundaryProps) {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <title>{SITE_ERROR_DOCUMENT_TITLE}</title>
        <RetryStatus>
          <ErrorPage
            error={error}
            retry={retry}
            frame="page"
            segment="global"
            title={SITE_ERROR_TITLE}
            text={SITE_ERROR_TEXT}
            link={<a href={routes.home()}>Back to the home page</a>}
          />
          <SiteFooter />
        </RetryStatus>
      </body>
    </html>
  );
}
