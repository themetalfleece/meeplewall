import { cardFontSizes } from "@/components/GameBoxViewer/GameBoxViewer.data";
import styles from "./TitleCard.module.css";
import type { TitleCardProps } from "./TitleCard.types";

/**
 * A game's title card as real text, the front of a box with no cover worth showing: its name and
 * year on its shelf's colour. It fills its parent, which must be a size container, since the text
 * follows the card's shorter side as the 3D card's does, raised to the reader's text size or not
 * (`fit`). With a `label` it is one image so named,
 * its text hidden from assistive technology; without one it is hidden whole.
 */
export function TitleCard({ name, year, tokens, label, fit }: TitleCardProps) {
  const sizes = cardFontSizes({ name, year });
  const fontSizes = fit === "front" ? sizes.front : sizes;
  // The card's colours are tokens named per shelf, shared with the 3D card.
  const colours = {
    background: `var(${tokens.background})`,
    color: `var(${tokens.ink})`,
  };
  const text = (
    <>
      <span
        className={styles.cardName}
        // At least the body text size where the card has room, never so large a word breaks.
        style={{ fontSize: fontSizes.name }}
        aria-hidden="true"
        // `CARD_PART_ATTRIBUTE` and `CARD_FRONT_SIZE_ATTRIBUTE`, which a travelling copy sizes by.
        data-card-part="name"
        data-card-front-size={sizes.front.name}
      >
        {name}
      </span>
      {fontSizes.year !== null && (
        <span
          className={styles.cardYear}
          style={{ fontSize: fontSizes.year }}
          aria-hidden="true"
          data-card-part="year"
          data-card-front-size={sizes.front.year ?? undefined}
        >
          {year}
        </span>
      )}
    </>
  );

  if (label === null) {
    return (
      <div className={styles.card} style={colours} aria-hidden="true">
        {text}
      </div>
    );
  }

  return (
    <div className={styles.card} style={colours} role="img" aria-label={label}>
      {text}
    </div>
  );
}
