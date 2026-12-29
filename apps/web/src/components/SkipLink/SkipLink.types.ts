/** Where the skip link leads, and what it says. */
export interface SkipTarget {
  id: string;
  label: string;
}

/** A route's dynamic params, as `useParams()` gives them: `uId` and `gId` for the skip link. */
export type RouteParams = Readonly<
  Record<string, string | string[] | undefined>
>;
