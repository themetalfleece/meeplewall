"use client";

import { Button } from "@meeplewall/ui/molecules/Button";
import { useInstallPrompt } from "./InstallPrompt.hooks";
import styles from "./InstallPrompt.module.css";

/** Offers to install the app: the browser's prompt where there is one, a how-to on iOS. */
export function InstallPrompt() {
  const { promptRef, view, install, dismiss } = useInstallPrompt();
  if (view === "hidden") {
    return null;
  }

  return (
    <aside
      ref={promptRef}
      className={styles.prompt}
      aria-label="Install Meeplewall"
    >
      {view === "install" ? (
        <>
          <p className={styles.text}>
            Install Meeplewall to open collections from your home screen.
          </p>
          <Button size="sm" onClick={install}>
            Install
          </Button>
        </>
      ) : (
        <p className={styles.text}>
          To install Meeplewall, tap Share, then Add to Home Screen.
        </p>
      )}
      <Button
        className={styles.dismiss}
        size="sm"
        appearance="secondary"
        onClick={dismiss}
      >
        Not now
      </Button>
    </aside>
  );
}
