"use client";

import { use } from "react";
import {
  FailureToldContext,
  useNavigationFailure,
} from "./CollectionSplit.hooks";
import type { UnlessGameFailedProps } from "./CollectionSplit.types";
import { GameFailureNotice } from "./GameFailureNotice.component";

/**
 * A game's skeleton, or why the game could not be loaded, with a retry, once its request fails;
 * nothing where the pane already says so above, of a game opened after this one failed.
 */
export function UnlessGameFailed({ children }: UnlessGameFailedProps) {
  const failure = useNavigationFailure();
  const isToldAbove = use(FailureToldContext);
  if (isToldAbove) {
    return null;
  }
  if (failure !== null) {
    return <GameFailureNotice failure={failure} isAlone={true} />;
  }

  return children;
}
