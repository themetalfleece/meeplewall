import Link from "next/link";
import { Badges } from "@/components/Badges/Badges.component";
import { cardTokensFor } from "@/components/GameBoxViewer/GameBoxViewer.data";
import { TitleCard } from "@/components/TitleCard/TitleCard.component";
import { chosenShelfOf } from "@/lib/collection/shelves";
import { gameLinkAttributes } from "@/lib/game/game-link";
import { routes } from "@/lib/navigation/route-params";
import styles from "./GameDetail.module.css";
import type { OwnerExpansionsProps } from "./GameDetail.types";
import { NameWithYear } from "./NameWithYear.component";

/**
 * The owner's expansions of the game, each with its thumbnail and their badges, linking to the
 * expansion's page within the collection. One with no image at all shows its title card in the
 * colour of the first chosen shelf it sits on, as the collection's views draw it. Renders nothing
 * when there are none.
 */
export function OwnerExpansions({
  username,
  query,
  expansions,
}: OwnerExpansionsProps) {
  if (expansions.length === 0) {
    return null;
  }

  return (
    <section className={styles.ownerExpansions}>
      <h2 className={styles.sectionHeading}>Expansions in this collection</h2>
      <ul className={styles.ownerExpansionList}>
        {expansions.map((expansion) => (
          <li key={expansion.bggId}>
            <Link
              className={styles.ownerExpansion}
              href={routes.collectionGame({
                username,
                query,
                bggId: expansion.bggId,
                name: expansion.name,
              })}
              {...gameLinkAttributes(expansion)}
            >
              {expansion.thumbUrl === null ? (
                <span className={styles.thumbCard}>
                  <TitleCard
                    name={expansion.name}
                    year={expansion.year}
                    tokens={cardTokensFor(
                      chosenShelfOf({ card: expansion, shelves: query.shelves })
                    )}
                    label={null}
                    fit="reader"
                  />
                </span>
              ) : (
                // biome-ignore lint/performance/noImgElement: thumbnails are already sized WebP on R2, so the image optimiser would only re-encode them.
                <img
                  className={styles.thumb}
                  src={expansion.thumbUrl}
                  alt=""
                  width={56}
                  height={56}
                  loading="lazy"
                  decoding="async"
                />
              )}
              <div className={styles.ownerExpansionText}>
                <span className={styles.ownerExpansionName}>
                  <NameWithYear
                    name={expansion.name}
                    year={expansion.year}
                    yearClassName={styles.relatedYear}
                  />
                </span>
                <Badges badges={expansion.badges} size="small" />
              </div>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
