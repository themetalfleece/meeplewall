"use client";

import Script from "next/script";
import type { UmamiScriptProps } from "./Analytics.types";
import { openPageViewQueue } from "./PageViewTracker.tracking";

/**
 * Umami's tracker, loaded once the page is interactive. It counts nothing by itself
 * (`data-auto-track="false"`): `PageViewTracker` sends each view. It drops the query from the
 * addresses it reads, counts only on the site's own host, and nothing for a browser that sends
 * Do Not Track. Once it has loaded, the views held until then are sent.
 */
export function UmamiScript({
  scriptUrl,
  websiteId,
  siteHostname,
}: UmamiScriptProps) {
  return (
    <Script
      src={scriptUrl}
      strategy="afterInteractive"
      data-website-id={websiteId}
      data-auto-track="false"
      data-exclude-search="true"
      data-domains={siteHostname}
      data-do-not-track="true"
      onReady={openPageViewQueue}
    />
  );
}
