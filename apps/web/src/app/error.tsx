"use client";

import { ErrorPage } from "@/components/ErrorPage/ErrorPage.component";
import {
  SITE_ERROR_DOCUMENT_TITLE,
  SITE_ERROR_TEXT,
  SITE_ERROR_TITLE,
} from "@/components/ErrorPage/ErrorPage.constants";
import type { ErrorBoundaryProps } from "@/components/ErrorPage/ErrorPage.types";
import { routes } from "@/lib/navigation/route-params";

/**
 * A page that failed to render, inside the root layout, so the header and the footer stay. Its
 * title replaces the failed page's, which may name what could not be shown. The way home is a
 * plain link: a client navigation to the same path, as from a failed home page, would leave the
 * boundary showing.
 */
export default function RootError({ error, retry }: ErrorBoundaryProps) {
  return (
    <>
      <title>{SITE_ERROR_DOCUMENT_TITLE}</title>
      <ErrorPage
        error={error}
        retry={retry}
        frame="page"
        segment="root"
        title={SITE_ERROR_TITLE}
        text={SITE_ERROR_TEXT}
        link={<a href={routes.home()}>Back to the home page</a>}
      />
    </>
  );
}
