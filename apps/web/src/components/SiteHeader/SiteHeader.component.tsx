import { Suspense } from "react";
import Link from "next/link";
import { LinkExternal } from "@meeplewall/ui/atoms/LinkExternal";
import {
  SkipLink,
  SkipLinkFallback,
} from "@/components/SkipLink/SkipLink.component";
import { SITE_NAME } from "@/lib/config/brand";
import { externalLinks } from "@/lib/navigation/external-links";
import { routes } from "@/lib/navigation/route-params";
import styles from "./SiteHeader.module.css";

/** The site's header: the skip link first, then the wordmark and BGG's credit. */
export function SiteHeader() {
  return (
    <header className={styles.header}>
      <Suspense fallback={<SkipLinkFallback />}>
        <SkipLink />
      </Suspense>
      <Link href={routes.home()} className={styles.brand}>
        {SITE_NAME}
      </Link>
      <LinkExternal className={styles.credit} href={externalLinks.bggHome}>
        Data from BoardGameGeek
      </LinkExternal>
    </header>
  );
}
