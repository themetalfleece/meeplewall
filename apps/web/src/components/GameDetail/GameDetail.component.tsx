import Link from "next/link";
import { Button } from "@meeplewall/ui/molecules/Button";
import { GameBoxViewer } from "@/components/GameBoxViewer/GameBoxViewer.component";
import { descriptionBlocks } from "@/lib/game/description";
import {
  externalLinks,
  VIEW_ON_BGG_LABEL,
} from "@/lib/navigation/external-links";
import { routes } from "@/lib/navigation/route-params";
import { ExpansionFor } from "./ExpansionFor.component";
import { GameCredits } from "./GameCredits.component";
import { GameDescription } from "./GameDescription.component";
import {
  collectionContext,
  gameCredits,
  gameFacts,
  gameTags,
} from "./GameDetail.data";
import styles from "./GameDetail.module.css";
import type { GameDetailProps } from "./GameDetail.types";
import { NameWithYear } from "./NameWithYear.component";
import { OwnerExpansions } from "./OwnerExpansions.component";
import { RelatedGames } from "./RelatedGames.component";
import { TagButton } from "./TagButton.component";

/**
 * One game: its box, flat or in 3D, beside its facts, tags and description, then the
 * games BGG links to it. An expansion's base games follow the credits, so the title, facts and
 * credits stay where the skeleton held them as those arrive. Within a collection the owner's expansions
 * come next and a link leads to the game's own page, which alone shows its credits and lists every
 * expansion BGG names below. There a tag also filters the collection when pressed. In a
 * collection's pane it reads in one column, its box no taller than the title leaves room for on
 * the first screen, except in the phone sheet at 820 px or less, which puts the box in a narrower
 * column beside the details, and in a sheet under 600 px wide beside the title alone, with the
 * rest under both.
 */
export function GameDetail({
  game,
  relations,
  expansions,
  cardShelf,
  titleId,
}: GameDetailProps) {
  const facts = gameFacts(game);
  const collection = collectionContext(expansions);
  // Beside a collection the game says only what helps pick it; its own page names who made it.
  const credits = collection === null ? gameCredits(game) : [];
  const tags = gameTags({
    game,
    filterIds: expansions.source === "owner" ? expansions.tagIds : [],
  });
  const description =
    game.description === null ? [] : descriptionBlocks(game.description);

  return (
    <article className={styles.layout}>
      <GameBoxViewer
        key={game.bggId}
        bggId={game.bggId}
        box={game.box}
        name={game.name}
        year={game.year}
        cardShelf={cardShelf}
      />
      <div className={styles.details}>
        <h1
          className={styles.title}
          id={titleId}
          tabIndex={titleId === undefined ? undefined : -1}
          // `PANE_TITLE_ATTRIBUTE`, which a collection's pane brings into view as it opens.
          data-pane-title=""
        >
          <NameWithYear
            name={game.name}
            year={game.year}
            yearClassName={styles.year}
          />
        </h1>
        {facts.length > 0 && (
          <dl className={styles.facts}>
            {facts.map((fact) => (
              <div key={fact.label} className={styles.fact}>
                <dt>{fact.label}</dt>
                <dd>{fact.value}</dd>
              </div>
            ))}
          </dl>
        )}
        {credits.length > 0 && <GameCredits rows={credits} />}
        {relations.expansionFor.length > 0 && (
          <ExpansionFor
            baseGames={relations.expansionFor}
            collection={collection}
          />
        )}
        {expansions.source === "owner" && (
          <OwnerExpansions
            username={expansions.username}
            query={expansions.query}
            expansions={expansions.items}
          />
        )}
        {tags.length > 0 && (
          <ul className={styles.tags}>
            {tags.map((tag) => (
              <li key={tag.name}>
                {tag.tagId === null ? (
                  <span className={styles.tag}>{tag.name}</span>
                ) : (
                  <TagButton name={tag.name} tagId={tag.tagId} />
                )}
              </li>
            ))}
          </ul>
        )}
        {description.length > 0 && <GameDescription blocks={description} />}
        <div className={styles.sources}>
          {collection !== null && (
            <Link className={styles.source} href={routes.game(game)}>
              View on Meeplewall
            </Link>
          )}
          <Button
            href={externalLinks.bggGame(game.bggId)}
            appearance="secondary"
            size="sm"
            isExternal
          >
            {VIEW_ON_BGG_LABEL}
          </Button>
        </div>
      </div>
      <RelatedGames
        relations={relations}
        listExpansions={expansions.source === "bgg"}
      />
    </article>
  );
}
