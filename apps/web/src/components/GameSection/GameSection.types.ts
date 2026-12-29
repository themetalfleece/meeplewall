import type { RouteSearchParams } from "@/lib/navigation/route-params";

export interface GameSectionProps {
  /** The still-encoded `[gId]` segment, alongside any others the route has. */
  params: Promise<{ gId: string }>;
}

export interface TitlePlaceholderProps {
  /** The game's pathname, or null where the window's address is already the game's. */
  pathname: string | null;
}

export interface GameSectionSkeletonProps {
  /** The game's pathname, where the window's address is not yet the game's. */
  pathname?: string | null | undefined;
}

export interface CollectionGameSectionProps extends RouteSearchParams {
  /** The still-encoded `[uId]` and `[gId]` segments. */
  params: Promise<{ uId: string; gId: string }>;
}
