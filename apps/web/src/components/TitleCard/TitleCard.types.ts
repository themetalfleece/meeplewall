import type { CardTokens } from "@/components/GameBoxViewer/GameBoxViewer.types";

export interface TitleCardProps {
  name: string;
  year: number | null;
  /** The custom properties its colour and text colour are read from. */
  tokens: CardTokens;
  /**
   * The card's name for assistive technology, as one image; null where something beside it
   * already names the game, such as a link's text, so the card is hidden from it.
   */
  label: string | null;
  /**
   * How its text is sized: `reader`, raised to the reader's text size where the card has room;
   * `front`, in the card's own units alone, so it scales with the front as a picture would, as
   * the game's stage shows it and a travelling copy of it lands.
   */
  fit: "reader" | "front";
}
