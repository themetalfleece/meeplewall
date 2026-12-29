import { Suspense } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { GamePageSkeleton } from "@/components/GameSection/GamePageSkeleton.component";
import { GameSection } from "@/components/GameSection/GameSection.component";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import { gameMetadata } from "@/lib/game/game-metadata";
import { gameReadStateOf } from "@/lib/game/game-read-header";
import type { GameRouteProps } from "@/lib/navigation/route-params";
import styles from "./page.module.css";

export async function generateMetadata({
  params,
}: GameRouteProps): Promise<Metadata> {
  const gameRead = gameReadStateOf(await headers());

  return gameMetadata({ segment: (await params).gId, gameRead });
}

export default function GamePage({ params }: GameRouteProps) {
  return (
    <main id={MAIN_CONTENT_ID} className={styles.main} tabIndex={-1}>
      <Suspense fallback={<GamePageSkeleton />}>
        <GameSection params={params} />
      </Suspense>
    </main>
  );
}
