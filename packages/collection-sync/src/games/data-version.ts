/**
 * The version of what is stored of a game from BGG's `thing` answer. Raise it by one in the change
 * that starts storing a new field or reads one differently: on its next start the sync worker
 * refetches every game stored by an earlier version, in the background. A change to the box size
 * estimate alone needs no BGG request and raises `BOX_ESTIMATE_VERSION` instead.
 */
export const GAME_DATA_VERSION = 2;

/**
 * The version of what is stored of a collection's items from BGG's `collection` answer. Raise it by
 * one in the change that starts storing a new field: a collection stored by an earlier version is
 * synced again at its next visit, even within the day.
 */
export const COLLECTION_DATA_VERSION = 1;
