import { z } from "zod";
import {
  type CollectionQuery,
  collectionQueryString,
  DEFAULT_COLLECTION_QUERY,
} from "@/lib/collection/collection-state";

/** BGG usernames are letters, digits, underscores and the odd space, dot or dash. */
const usernameSchema = z
  .string()
  .trim()
  .regex(/^[A-Za-z0-9_][A-Za-z0-9_ .-]{0,49}$/);

/** A BGG id, optionally followed by a dash and a slug that is never read. */
const GAME_SEGMENT = /^([1-9][0-9]{0,8})(?:-.*)?$/;

/** Long enough to name any real game, short enough to keep a shared link readable. */
const SLUG_MAX_LENGTH = 60;

/** `segment` percent-decoded, or null when its escapes are malformed. */
export function decodeSegment(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

/** `value` trimmed when it can be a BGG username, else null. */
export function validateUsername(value: string): string | null {
  const result = usernameSchema.safeParse(value);

  return result.success ? result.data : null;
}

/** The BGG username in a `[uId]` segment, or null when it cannot be one. */
export function parseUsername(segment: string): string | null {
  const decoded = decodeSegment(segment);

  return decoded === null ? null : validateUsername(decoded);
}

/**
 * The BGG game id in a `[gId]` segment such as `13` or `13-catan`, or null when it does not
 * start with a positive integer. The slug is ignored, so a stale one still finds the game.
 */
export function parseGameId(segment: string): number | null {
  const id = GAME_SEGMENT.exec(segment)?.[1];

  return id === undefined ? null : Number(id);
}

/** `name` as lowercase ASCII words joined by dashes, or empty when no letter or digit survives. */
export function gameSlug(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, SLUG_MAX_LENGTH)
    .replace(/^-+|-+$/g, "");
}

export interface GameLink {
  bggId: number;
  name: string;
}

/** The canonical `[gId]` segment for a game: `13-catan`, or just `13` when the slug is empty. */
export function gameSegment({ bggId, name }: GameLink): string {
  const slug = gameSlug(name);

  return slug === "" ? String(bggId) : `${bggId}-${slug}`;
}

/** Path helpers, so every link to a route is built one way. Fixed paths are functions too. */
export const routes = {
  home: () => "/",
  collection: (username: string) => `/u/${encodeURIComponent(username)}`,
  /** The collection in the state `query` names: its shelves, search, sort, filters and view. */
  collectionState: ({
    username,
    query,
  }: {
    username: string;
    query: CollectionQuery;
  }) => `/u/${encodeURIComponent(username)}${collectionQueryString(query)}`,
  /** `query` is the collection state the game's page orders its neighbours by and links back to. */
  collectionGame: ({
    username,
    query = DEFAULT_COLLECTION_QUERY,
    ...game
  }: GameLink & { username: string; query?: CollectionQuery }) =>
    `/u/${encodeURIComponent(username)}/g/${gameSegment(game)}${collectionQueryString(query)}`,
  game: (game: GameLink) => `/g/${gameSegment(game)}`,
  syncStatus: (username: string) => `/api/sync/${encodeURIComponent(username)}`,
  /** The stream of a collection's status, as `syncStatus` answers it once. */
  syncEvents: (username: string) =>
    `/api/sync/${encodeURIComponent(username)}/events`,
  gameFetch: (bggId: number) => `/api/game-fetch/${bggId}`,
  /** The stream of a game fetch's status, as `gameFetch` answers it once. */
  gameFetchEvents: (bggId: number) => `/api/game-fetch/${bggId}/events`,
  /** The stream that says when a stored game's cover is there. */
  coverEvents: (bggId: number) => `/api/cover/${bggId}/events`,
  refresh: (username: string) => `/api/refresh/${encodeURIComponent(username)}`,
  view: (username: string) => `/api/view/${encodeURIComponent(username)}`,
  about: () => "/about",
  privacy: () => "/privacy",
  sitemapIndex: () => "/sitemap.xml",
  pagesSitemap: () => "/sitemaps/pages.xml",
  /** One file of the game sitemap, counted from 1. */
  gamesSitemap: (page: number) => `/sitemaps/games/${page}.xml`,
} satisfies Record<string, (...args: never[]) => string>;

/** Where a pathname sits in a user's collection: the collection's own path, and whether a game is open. */
export interface CollectionPath {
  /** `/u/<username>`, still encoded as the pathname has it. */
  collection: string;
  /** The open game's `[gId]` segment, still encoded, or null on the collection itself. */
  gameSegment: string | null;
}

const COLLECTION_PATH = /^(\/u\/[^/]+)(?:\/g\/([^/]+))?\/?$/;

/**
 * Reads a pathname as a collection's (`/u/<name>`) or a game's within it (`/u/<name>/g/<id>`),
 * or null for any other route, so the collection and its open game count as one place.
 */
export function collectionPathOf(pathname: string): CollectionPath | null {
  const match = COLLECTION_PATH.exec(pathname);
  if (match === null) {
    return null;
  }
  const [, collection = "", gameSegment = null] = match;

  return { collection, gameSegment };
}

/**
 * Whether two paths are one user's collection. BGG usernames are case-insensitive, so `/u/alice`
 * and `/u/Alice` are the same collection.
 */
export function isSameCollectionPath({
  first,
  second,
}: {
  first: CollectionPath;
  second: CollectionPath;
}): boolean {
  return first.collection.toLowerCase() === second.collection.toLowerCase();
}

/** The props Next.js passes each route. Params arrive still encoded and as a promise. */
export interface UserRouteProps {
  params: Promise<{ uId: string }>;
}

export interface GameRouteProps {
  params: Promise<{ gId: string }>;
}

export interface UserGameRouteProps {
  params: Promise<{ uId: string; gId: string }>;
}

/** The query a page receives, one entry per name, an array for a repeated one. */
export type PageQuery = Record<string, string | string[] | undefined>;

/** The query a page receives, as a promise like its params. */
export interface RouteSearchParams {
  searchParams: Promise<PageQuery>;
}

/** A page's query as `URLSearchParams`, every value of a repeated name kept in order. */
export function searchParamsOf(query: PageQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const [name, value] of Object.entries(query)) {
    const values = Array.isArray(value) ? value : [value];
    for (const each of values) {
      if (each !== undefined) {
        params.append(name, each);
      }
    }
  }

  return params;
}

/** What a game sitemap file's route handler receives: `[page]` is the file name, such as `1.xml`. */
export interface GameSitemapRouteContext {
  params: Promise<{ page: string }>;
}

/** What a `[uId]` route handler's second argument carries: the same params a page gets. */
export type UserRouteContext = UserRouteProps;
