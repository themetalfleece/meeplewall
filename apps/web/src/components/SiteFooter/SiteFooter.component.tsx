import Image from "next/image";
import Link from "next/link";
import { BGG_NOTICE } from "@/lib/config/brand";
import { externalLinks } from "@/lib/navigation/external-links";
import { routes } from "@/lib/navigation/route-params";
import styles from "./SiteFooter.module.css";

export function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <a className={styles.logo} href={externalLinks.bggHome} rel="noreferrer">
        {/* BGG's official files, unaltered: the colour logo on a light page, the reversed one on a dark page. CSS shows one. */}
        <Image
          className={styles.logoLight}
          src="/powered-by-bgg.svg"
          alt="Powered by BGG"
          width={171}
          height={38}
        />
        <Image
          className={styles.logoDark}
          src="/powered-by-bgg-reversed.svg"
          alt="Powered by BGG"
          width={171}
          height={38}
        />
      </a>
      <p className={styles.notice}>{BGG_NOTICE}</p>
      <nav className={styles.links} aria-label="Site information">
        <Link href={routes.about()}>About</Link>
        <Link href={routes.privacy()}>Privacy</Link>
        <a href={externalLinks.sourceCode} rel="noreferrer">
          Source code
        </a>
      </nav>
    </footer>
  );
}
