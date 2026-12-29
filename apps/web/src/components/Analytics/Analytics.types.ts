import type { UmamiConfig } from "@/lib/config/env.client";

export interface AnalyticsProps {
  /** The host of the site's own address (`SITE_URL`): Umami counts views on this host alone. */
  siteHostname: string;
}

export interface UmamiScriptProps extends UmamiConfig {
  siteHostname: string;
}
