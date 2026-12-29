import type { ReactNode } from "react";
import type { Metadata, Viewport } from "next";
import { fontVariables } from "@meeplewall/ui/Theme/fonts";
import { Analytics } from "@/components/Analytics/Analytics.component";
import { InstallPrompt } from "@/components/InstallPrompt/InstallPrompt.component";
import { Providers } from "@/components/Providers/Providers.component";
import { ServiceWorkerRegistration } from "@/components/ServiceWorkerRegistration/ServiceWorkerRegistration.component";
import { SiteFooter } from "@/components/SiteFooter/SiteFooter.component";
import { SiteHeader } from "@/components/SiteHeader/SiteHeader.component";
import { TabTitle } from "@/components/TabTitle/TabTitle.component";
import {
  BRAND_BACKGROUND_COLOR,
  BRAND_BACKGROUND_COLOR_DARK,
  SITE_DESCRIPTION,
  SITE_NAME,
} from "@/lib/config/brand";
import { siteUrl } from "@/lib/config/env";

import "@meeplewall/ui/Theme/registry.css";
import "./globals.css";

interface RootLayoutProps {
  children: ReactNode;
}

export function generateMetadata(): Metadata {
  return {
    metadataBase: siteUrl(),
    title: { default: SITE_NAME, template: `%s | ${SITE_NAME}` },
    description: SITE_DESCRIPTION,
    openGraph: { siteName: SITE_NAME, type: "website" },
    appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "default" },
  };
}

// The browser's chrome follows the page's scheme, which follows the system. The page runs to the
// screen's edges, under a phone's camera and home bar, and keeps its content clear of them with the
// safe-area insets, which are 0 without `cover`.
export const viewport: Viewport = {
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: BRAND_BACKGROUND_COLOR },
    {
      media: "(prefers-color-scheme: dark)",
      color: BRAND_BACKGROUND_COLOR_DARK,
    },
  ],
};

export default function RootLayout({ children }: RootLayoutProps) {
  return (
    <html lang="en" className={fontVariables}>
      <body>
        <Providers>
          <SiteHeader />
          {children}
          <SiteFooter />
          <InstallPrompt />
        </Providers>
        <TabTitle />
        <ServiceWorkerRegistration />
        <Analytics siteHostname={siteUrl().hostname} />
      </body>
    </html>
  );
}
