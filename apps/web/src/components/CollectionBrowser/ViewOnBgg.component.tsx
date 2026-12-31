import { NewTabMark } from "@meeplewall/ui/atoms/NewTabMark";
import { Button } from "@meeplewall/ui/molecules/Button";
import { VIEW_ON_BGG_LABEL } from "@/lib/navigation/external-links";
import styles from "./CollectionBrowser.module.css";
import type { ViewOnBggProps } from "./CollectionBrowser.types";

/**
 * The way from a collection to the same one on BoardGameGeek, beside its title. In the skeleton,
 * which does not know whose collection it stands for, it holds its room and links nowhere. It hides
 * while a game is open beside the collection, with its own link to BoardGameGeek.
 */
export function ViewOnBgg({ href }: ViewOnBggProps) {
  if (href === null) {
    return (
      <Button className={styles.viewOnBgg} appearance="secondary" size="sm">
        {VIEW_ON_BGG_LABEL}
        <NewTabMark />
      </Button>
    );
  }

  return (
    <Button
      className={styles.viewOnBgg}
      href={href}
      appearance="secondary"
      size="sm"
      isExternal
    >
      {VIEW_ON_BGG_LABEL}
    </Button>
  );
}
