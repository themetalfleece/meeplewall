import styles from "./BggAddressHint.module.css";
import type { BggAddressHintProps } from "./BggAddressHint.types";

/**
 * Says that a profile or collection address on BGG opens here once its host is swapped for this
 * site's. The example under it shows the swap, and is kept from screen readers, which would read
 * the struck host as part of the address.
 */
export function BggAddressHint({ siteHost }: BggAddressHintProps) {
  return (
    <aside className={styles.hint} aria-labelledby="bgg-address-hint">
      <p id="bgg-address-hint" className={styles.text}>
        On a BoardGameGeek profile or collection? Replace boardgamegeek.com with{" "}
        {siteHost} in the address to open it here.
      </p>
      <p className={styles.example} aria-hidden="true">
        <del className={styles.old}>boardgamegeek.com</del>{" "}
        <span className={styles.address}>
          <strong className={styles.new}>{siteHost}</strong>/profile/username
        </span>
      </p>
    </aside>
  );
}
