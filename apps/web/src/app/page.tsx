import type { Metadata } from "next";
import { BggAddressHint } from "@/components/BggAddressHint/BggAddressHint.component";
import { CuratedCollections } from "@/components/CuratedCollections/CuratedCollections.component";
import { HomeShelf } from "@/components/HomeShelf/HomeShelf.component";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import { UsernameForm } from "@/components/UsernameForm/UsernameForm.component";
import { CURATED_COLLECTIONS } from "@/lib/collection/curated-collections";
import { SITE_DESCRIPTION, SITE_NAME } from "@/lib/config/brand";
import { siteUrl } from "@/lib/config/env";
import { routes } from "@/lib/navigation/route-params";
import { pageMetadata } from "@/lib/next/metadata";
import styles from "./page.module.css";

export const metadata: Metadata = pageMetadata({
  title: SITE_NAME,
  description: SITE_DESCRIPTION,
  canonical: routes.home(),
});

export default function HomePage() {
  return (
    <main id={MAIN_CONTENT_ID} className={styles.main} tabIndex={-1}>
      <section className={styles.hero}>
        <div className={styles.intro}>
          <h1 className={styles.title}>
            Board game collections, shelved as boxes.
          </h1>
          <p className={styles.lede}>
            Type a BoardGameGeek username to see their collection. The first
            visit fetches it from BGG, and it stays fresh for a day after that.
          </p>
          <UsernameForm />
        </div>
        <HomeShelf />
      </section>
      <CuratedCollections collections={CURATED_COLLECTIONS} />
      <BggAddressHint siteHost={siteUrl().host} />
    </main>
  );
}
