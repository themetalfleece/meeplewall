import type { MouseEvent } from "react";
import { useParams } from "next/navigation";
import { MAIN_CONTENT_ID } from "./SkipLink.constants";
import { skipTargetOf } from "./SkipLink.data";

/** Moves focus to `id`, or to the page's main content while it has not streamed in yet. */
function focusTarget(id: string): boolean {
  const target =
    document.getElementById(id) ?? document.getElementById(MAIN_CONTENT_ID);
  if (target === null) {
    return false;
  }
  if (!target.hasAttribute("tabindex")) {
    target.setAttribute("tabindex", "-1");
  }
  target.focus();

  return true;
}

/** Where the skip link leads on this route, and its click, which moves focus there. */
export function useSkipLink() {
  const target = skipTargetOf(useParams());

  function handleClick(event: MouseEvent<HTMLAnchorElement>) {
    if (focusTarget(target.id)) {
      event.preventDefault();
    }
  }

  return { target, handleClick };
}
