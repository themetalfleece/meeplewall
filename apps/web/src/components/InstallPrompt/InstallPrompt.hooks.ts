import { useEffect, useRef, useState } from "react";
import { durationMs } from "@/components/GameSheet/GameSheet.data";
import { MAIN_CONTENT_ID } from "@/components/SkipLink/SkipLink.constants";
import {
  installPromptView,
  readInstallEnvironment,
  rememberDismissal,
} from "./InstallPrompt.data";
import type {
  BeforeInstallPromptEvent,
  InstallEnvironment,
} from "./InstallPrompt.types";

/**
 * The install prompt's state. Keeps Chrome's `beforeinstallprompt` event so the app shows its own
 * button, and reads the platform after mount so the server render and hydration agree.
 */
export function useInstallPrompt() {
  const promptRef = useRef<HTMLElement>(null);
  const [environment, setEnvironment] = useState<InstallEnvironment | null>(
    null
  );
  const [promptEvent, setPromptEvent] =
    useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    setEnvironment(readInstallEnvironment(window));

    function handleBeforeInstallPrompt(event: BeforeInstallPromptEvent) {
      // Stops Chrome's own mini-infobar, so the app's prompt is the only one.
      event.preventDefault();
      setPromptEvent(event);
    }

    function handleAppInstalled() {
      setPromptEvent(null);
      setEnvironment((current) =>
        updateEnvironment(current, { isInstalled: true })
      );
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleBeforeInstallPrompt
      );
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  /** The prompt goes with the button pressed, so focus inside it moves to the page's content. */
  function moveFocusOff() {
    if (promptRef.current?.contains(document.activeElement)) {
      document.getElementById(MAIN_CONTENT_ID)?.focus({ preventScroll: true });
    }
  }

  /** Whether a button was pressed already, so a second press as it fades does nothing. */
  function isLeaving(): boolean {
    return promptRef.current?.hasAttribute("data-leaving") === true;
  }

  /** Lets the prompt fade out, at once under reduced motion, then takes it off the page. */
  function leave(remove: () => void) {
    const prompt = promptRef.current;
    const fadeMs =
      prompt === null
        ? 0
        : durationMs(
            getComputedStyle(prompt).getPropertyValue("--ds-duration-fast")
          );
    if (prompt === null || fadeMs === 0) {
      remove();
      return;
    }
    prompt.setAttribute("data-leaving", "");
    window.setTimeout(remove, fadeMs);
  }

  function install() {
    if (promptEvent === null || isLeaving()) {
      return;
    }
    moveFocusOff();

    leave(() => setPromptEvent(null));
    // An event prompts once, whatever the user chooses, so it goes with the prompt.
    void promptEvent.prompt();
  }

  function dismiss() {
    if (isLeaving()) {
      return;
    }
    moveFocusOff();
    rememberDismissal(window);
    leave(() =>
      setEnvironment((current) =>
        updateEnvironment(current, { isDismissed: true })
      )
    );
  }

  return {
    promptRef,
    view: installPromptView({ environment, canPrompt: promptEvent !== null }),
    install,
    dismiss,
  };
}

/** The environment with `change` applied, or null while the page has not mounted. */
function updateEnvironment(
  environment: InstallEnvironment | null,
  change: Partial<InstallEnvironment>
): InstallEnvironment | null {
  if (environment === null) {
    return null;
  }

  return { ...environment, ...change };
}
