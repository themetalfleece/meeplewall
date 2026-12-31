import { type ReactNode, Suspense } from "react";
import { CollectionSection } from "@/components/CollectionSection/CollectionSection.component";
import { CollectionSectionSkeleton } from "@/components/CollectionSection/CollectionSectionSkeleton.component";
import { CollectionSplit } from "@/components/CollectionSplit/CollectionSplit.component";
import { SplitShareRule } from "@/components/CollectionSplit/SplitShareRule.component";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import type { UserRouteProps } from "@/lib/navigation/route-params";
import "./g/[gId]/error";
import "./g/[gId]/page";
import styles from "./layout.module.css";

interface CollectionLayoutProps extends UserRouteProps {
  children: ReactNode;
}

/**
 * A user's collection, which stays mounted while a game opens beside it, changes or closes, so
 * it keeps its state, its scroll and its 3D wall. The route's page renders only an unseen
 * mark at the document's top on the collection, and the game's pane with a game open; each page keeps its own metadata. The split's
 * share streams from the visitor's cookie in a boundary of its own, so the shell stays static.
 *
 * The game route's page and error page are imported so that their code comes with the collection's.
 * The router otherwise fetches it after a game's prefetch, and a connection lost in between puts the
 * app's error page in the collection's place, since the game's own error page is in that code.
 */
export default function CollectionLayout({
  params,
  children,
}: CollectionLayoutProps) {
  return (
    <main id={MAIN_CONTENT_ID} className={styles.main} tabIndex={-1}>
      <Suspense fallback={null}>
        <SplitShareRule />
      </Suspense>
      <CollectionSplit
        collection={
          <Suspense fallback={<CollectionSectionSkeleton />}>
            <CollectionSection params={params} />
          </Suspense>
        }
        pane={children}
      />
    </main>
  );
}
