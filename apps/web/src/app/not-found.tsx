import Link from "next/link";
import { RouteNotFoundTracker } from "@/components/Analytics/RouteNotFoundTracker.component";
import { ErrorFrame } from "@/components/ErrorPage/ErrorFrame.component";
import styles from "@/components/ErrorPage/ErrorPage.module.css";
import { routes } from "@/lib/navigation/route-params";

export default function NotFound() {
  return (
    <ErrorFrame frame="page">
      <h1 className={styles.title}>Not found</h1>
      <p className={styles.text}>That collection or game is not here.</p>
      <Link href={routes.home()}>Back to the home page</Link>
      <RouteNotFoundTracker />
    </ErrorFrame>
  );
}
