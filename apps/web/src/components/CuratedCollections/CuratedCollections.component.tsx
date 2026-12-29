import Link from "next/link";
import { routes } from "@/lib/navigation/route-params";
import styles from "./CuratedCollections.module.css";
import type { CuratedCollectionsProps } from "./CuratedCollections.types";

/**
 * The collections the operator lists, each a link to its collection, in the listed order.
 * Nothing at all, heading included, when the list is empty.
 */
export function CuratedCollections({ collections }: CuratedCollectionsProps) {
  if (collections.length === 0) {
    return null;
  }

  return (
    <section className={styles.section}>
      <h2 className={styles.heading}>Collections to browse</h2>
      <ul className={styles.list}>
        {collections.map(({ username, blurb }) => (
          <li key={username}>
            <Link className={styles.card} href={routes.collection(username)}>
              <span className={styles.name}>{username}</span>
              <span className={styles.blurb}>{blurb}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
