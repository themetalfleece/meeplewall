import { use, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { TagPicksContext } from "@/components/CollectionSplit/CollectionSplit.hooks";
import { parseCollectionQuery } from "@/lib/collection/collection-state";

/** Whether a collapsed list is open, and the handler that opens or closes it. */
export function useExpanded() {
  const [expanded, setExpanded] = useState(false);

  function handleToggle() {
    setExpanded((wasExpanded) => !wasExpanded);
  }

  return { expanded, handleToggle };
}

function noPicksOnServer(): null {
  return null;
}

/**
 * Whether the collection beside the open game is filtered by a tag, and the handler that
 * passes a press on it to that collection. The collection says so itself, since the address
 * follows a press only once the server answers; until it has, the address says.
 */
export function usePressedTag(tagId: number) {
  const picks = use(TagPicksContext);
  const searchParams = useSearchParams();
  const published = useSyncExternalStore(
    picks.subscribe,
    picks.getPicked,
    noPicksOnServer
  );
  const { tags } = parseCollectionQuery(
    new URLSearchParams(searchParams.toString())
  );
  const picked = published ?? tags;

  function handleClick() {
    picks.pick(tagId);
  }

  return { isPicked: picked.includes(tagId), handleClick };
}
