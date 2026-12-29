import Link from "next/link";
import styles from "./CollectionNav.module.css";
import type { BackLinkProps } from "./CollectionNav.types";

/** A link back to where the game was opened from: the collection, or an expansion's base game. */
export function BackLink({ label, href }: BackLinkProps) {
  return (
    <Link className={styles.back} href={href}>
      {label}
    </Link>
  );
}
