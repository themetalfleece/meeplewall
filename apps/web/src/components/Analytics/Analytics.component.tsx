"use client";

import { Suspense } from "react";
import { umamiConfig } from "@/lib/config/env.client";
import type { AnalyticsProps } from "./Analytics.types";
import { PageViewTracker } from "./PageViewTracker.component";
import { UmamiScript } from "./UmamiScript.component";

/**
 * Umami's page views: its tracker and one view per route. Renders nothing, and loads no script,
 * when the build was given no Umami configuration. The tracker reads the path, which a
 * prerendered page only has per request, so it sits in a `<Suspense>`: outside one, a build given
 * Umami's variables fails to prerender. The boundary renders with or without configuration, so a
 * browser handed a configuration the server lacked hydrates the same tree.
 */
export function Analytics({ siteHostname }: AnalyticsProps) {
  return (
    <Suspense fallback={null}>
      <ConfiguredAnalytics siteHostname={siteHostname} />
    </Suspense>
  );
}

function ConfiguredAnalytics({ siteHostname }: AnalyticsProps) {
  const config = umamiConfig();
  if (config === undefined) {
    return null;
  }

  return (
    <>
      <UmamiScript
        scriptUrl={config.scriptUrl}
        websiteId={config.websiteId}
        siteHostname={siteHostname}
      />
      <PageViewTracker />
    </>
  );
}
