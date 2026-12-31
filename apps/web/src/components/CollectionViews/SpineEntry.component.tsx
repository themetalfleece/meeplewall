import { useCallback, useId, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@meeplewall/ui/molecules/Button";
import { clsx } from "clsx";
import { gameLinkAttributes } from "@/lib/game/game-link";
import { routes } from "@/lib/navigation/route-params";
import {
  contextLineOf,
  entryTokensOf,
  expansionCountLabel,
  spineShelfTextOf,
  spineSizeOf,
} from "./CollectionViews.data";
import { useCoverMemory, useSpineDisclosure } from "./CollectionViews.hooks";
import styles from "./CollectionViews.module.css";
import type { ViewEntryProps } from "./CollectionViews.types";
import { ExpansionList } from "./ExpansionList.component";
import { SpineBox } from "./SpineBox.component";

/** A spine's accessible name: its title, then the context line and the shelves it sits on. */
function spineNameOf({
  title,
  contextLine,
  shelfText,
}: {
  title: string;
  contextLine: string | null;
  shelfText: string;
}): string {
  return [title, contextLine, shelfText]
    .filter((part) => part !== null && part !== "")
    .join(", ");
}

/**
 * A base game in the spine view, standing on the shelf spine out at its real proportions, a tin, a
 * tube or a bag as a box of its size: the title card turned on its side with its name and year in
 * the colour of its first chosen shelf (coral for a context entry). The spine is the game's link,
 * and its name says the game's shelves, which the colour alone would not; with any number of
 * shelves chosen but one they show under it too. Under it, the count of its expansions opens their
 * list over the shelf, and Escape or focus leaving the entry closes it again. While the view is 3D
 * the box stands over its slot: the name and year stay in the page over the 3D spine, which takes
 * the spine's colours, on a plate of the spine's own colour so they never rest on the bare page.
 * With its game open, the spine is the current page and its entry is marked.
 */
export function SpineEntry({
  username,
  query,
  entry,
  isNear,
  openGameId,
}: ViewEntryProps) {
  const { record, isContext, expansions } = entry;
  const isOpen = openGameId === record.bggId;
  const { box } = record;
  const tokens = entryTokensOf({ card: record, shelves: query.shelves });
  const slotRef = useRef<HTMLAnchorElement>(null);
  const memory = useCoverMemory(box.front);
  const [isDrawn, setIsDrawn] = useState(false);
  const handleDrawnChange = useCallback(
    (change: { isDrawn: boolean }) => setIsDrawn(change.isDrawn),
    []
  );
  const {
    isOpen: isListOpen,
    placement,
    buttonRef,
    handleToggle,
    handleKeyDown,
    handleBlur,
  } = useSpineDisclosure();
  const panelId = useId();
  const contextLine = isContext ? contextLineOf(query.shelves) : null;
  const shelfText = spineShelfTextOf(entry);
  const footLine = query.shelves.length === 1 ? null : shelfText;
  const href = routes.collectionGame({
    username,
    query,
    bggId: record.bggId,
    name: record.name,
  });

  return (
    // Escape from the count button or the list it opens closes the list, as focus leaving does.
    <li
      className={clsx(styles.spineEntry, isOpen && styles.openEntry)}
      data-entry-id={record.bggId}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
    >
      <Link
        ref={slotRef}
        className={clsx(
          styles.spine,
          isContext && styles.context,
          isDrawn && styles.drawn
        )}
        href={href}
        prefetch={isNear ? "auto" : false}
        {...gameLinkAttributes(record)}
        aria-current={isOpen ? "page" : undefined}
        // Named as one string, since the hidden parts a name is built from read with a space
        // before each comma.
        aria-label={spineNameOf({
          title:
            record.year === null
              ? record.name
              : `${record.name} (${record.year})`,
          contextLine,
          shelfText,
        })}
        // The spine's colours are tokens named per shelf, shared with the 3D card, which paints
        // the 3D spine under the name once it draws.
        style={{
          ...spineSizeOf(box),
          background: isDrawn ? undefined : `var(${tokens.background})`,
          color: `var(${tokens.ink})`,
        }}
      >
        {/* On a plate of the spine's colour, so the name reads whatever is under it once the
              slot's own colour goes: the 3D spine, or the page's ground in a frame the wall has
              not drawn. The spaces between the parts are shown text, which the flex layout draws
              as nothing, so the words a voice command reads off the spine start its name. */}
        <span
          className={styles.spineText}
          style={{ background: `var(${tokens.background})` }}
        >
          <span className={styles.spineTitle}>
            <span className={styles.spineName} dir="auto">
              {record.name}
            </span>
            {record.year !== null && " "}
            {record.year !== null && (
              <span className={styles.spineYear}>({record.year})</span>
            )}
          </span>
          {contextLine !== null && " "}
          {contextLine !== null && (
            <span className={styles.spineContext}>{contextLine}</span>
          )}
        </span>
      </Link>
      {isNear && (
        <SpineBox
          entry={entry}
          tokens={tokens}
          memory={memory}
          slotRef={slotRef}
          onDrawnChange={handleDrawnChange}
        />
      )}
      <div className={styles.spineFoot}>
        {expansions.length > 0 && (
          <>
            <Button
              ref={buttonRef}
              appearance="secondary"
              size="sm"
              aria-expanded={isListOpen}
              aria-controls={panelId}
              aria-label={expansionCountLabel({
                count: expansions.length,
                name: record.name,
              })}
              onClick={handleToggle}
            >
              {expansions.length}
            </Button>
            <div
              id={panelId}
              className={styles.spinePanel}
              data-side={placement.side}
              // The room the list of spines leaves on the side it opens toward, measured on open.
              style={
                placement.roomPx === null
                  ? undefined
                  : {
                      maxInlineSize: `min(var(--ds-collection-spine-panel-max-inline-size), ${placement.roomPx}px)`,
                    }
              }
              hidden={!isListOpen}
            >
              <ExpansionList
                username={username}
                query={query}
                entry={entry}
                openGameId={openGameId}
                isNear={isNear}
              />
            </div>
          </>
        )}
        {footLine !== null && (
          <span className={styles.spineShelves} aria-hidden="true">
            {/* A spine with no shelf to name holds the line, so the row's feet stay level. */}
            {footLine === "" ? "\u00a0" : footLine}
          </span>
        )}
      </div>
    </li>
  );
}
