import type { ReactNode } from "react";

/** What Next hands an `error.tsx` or `global-error.tsx` boundary. */
export interface ErrorBoundaryProps {
  /** The thrown value: an `Error` from a server render, anything at all from client code. */
  error: unknown;
  /** Fetches the segment again and renders it in place of the error page. */
  retry: () => void;
}

export interface ErrorPageProps extends ErrorBoundaryProps {
  /**
   * `page` stands as the page's `main`; `pane` sits in a collection's game pane, inside the
   * layout's `main`, its heading the pane's title.
   */
  frame: "page" | "pane";
  /** Which boundary showed the page, for the log line. */
  segment: string;
  title: string;
  text?: string | undefined;
  /** The way on: home, or back to the collection. */
  link: ReactNode;
}

export interface ErrorFrameProps {
  frame: ErrorPageProps["frame"];
  /** The heading's id, which names the pane's section; a page's `main` needs none. */
  titleId?: string | undefined;
  children: ReactNode;
}
