import styles from "./GameDetail.module.css";
import type { RelatedGamesProps } from "./GameDetail.types";
import { RelatedGameList } from "./RelatedGameList.component";
import { TitleWithCount } from "./TitleWithCount.component";

/**
 * The games BGG links to this one, below the game: every expansion with promos in a group of
 * their own (on the game's own page only), then what it reimplements, is reimplemented by and
 * integrates with. Renders nothing when BGG links none of them.
 */
export function RelatedGames({ relations, listExpansions }: RelatedGamesProps) {
  const { expansions, promos } = relations;
  const showExpansions =
    listExpansions && expansions.length + promos.length > 0;
  const groups = [
    { title: "Reimplements", games: relations.reimplements },
    { title: "Reimplemented by", games: relations.reimplementedBy },
    { title: "Integrates with", games: relations.integratesWith },
  ].filter((group) => group.games.length > 0);
  if (!showExpansions && groups.length === 0) {
    return null;
  }

  return (
    <div className={styles.relatedGames}>
      {showExpansions && (
        <section className={styles.relatedGroup}>
          <h2 className={styles.sectionHeading}>
            <TitleWithCount
              title="Expansions"
              count={expansions.length + promos.length}
            />
          </h2>
          {expansions.length > 0 && <RelatedGameList games={expansions} />}
          {promos.length > 0 && (
            <>
              <h3 className={styles.subHeading}>
                <TitleWithCount title="Promos" count={promos.length} />
              </h3>
              <RelatedGameList games={promos} />
            </>
          )}
        </section>
      )}
      {groups.map((group) => (
        <section key={group.title} className={styles.relatedGroup}>
          <h2 className={styles.sectionHeading}>{group.title}</h2>
          <RelatedGameList games={group.games} />
        </section>
      ))}
    </div>
  );
}
