import type { Metadata } from "next";
import Link from "next/link";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import { routes } from "@/lib/navigation/route-params";
import styles from "./page.module.css";

export const metadata: Metadata = {
  title: "Offline",
  robots: { index: false },
};

/** What the service worker serves for any page but the home page while the device is offline. */
export default function OfflinePage() {
  return (
    <main id={MAIN_CONTENT_ID} className={styles.main} tabIndex={-1}>
      <h1 className={styles.title}>You are offline</h1>
      <p className={styles.text}>
        Collections and games load from the network. Reconnect and try again.
      </p>
      <Link href={routes.home()}>Back to the home page</Link>
    </main>
  );
}
