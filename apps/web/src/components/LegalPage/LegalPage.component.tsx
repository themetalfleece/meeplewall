import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import styles from "./LegalPage.module.css";
import type { LegalPageProps } from "./LegalPage.types";

/** The prose layout shared by the about and privacy pages. */
export function LegalPage({ title, children }: LegalPageProps) {
  return (
    <main id={MAIN_CONTENT_ID} className={styles.main} tabIndex={-1}>
      <h1 className={styles.title}>{title}</h1>
      <div className={styles.body}>{children}</div>
    </main>
  );
}
