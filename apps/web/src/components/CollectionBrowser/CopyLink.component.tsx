"use client";

import { CheckIcon, LinkIcon } from "@meeplewall/ui/Icon";
import { Button } from "@meeplewall/ui/molecules/Button";
import { useCopyLink } from "./CollectionBrowser.hooks";
import styles from "./CollectionBrowser.module.css";
import type { CopyLinkProps } from "./CollectionBrowser.types";

/**
 * The button beside the collection's title that copies the collection's plain address. The address
 * bar already holds the one with the state on screen. It says "Copied" for a moment, in the room its
 * resting label holds.
 */
export function CopyLink({ path }: CopyLinkProps) {
  const { isCopied, handleClick } = useCopyLink({ path });

  return (
    <div className={styles.copyLink}>
      <Button appearance="secondary" size="sm" onClick={handleClick}>
        {isCopied ? <CheckIcon size={16} /> : <LinkIcon size={16} />}
        <span className={styles.copyLinkLabel}>
          <span data-shown={!isCopied}>Copy link</span>
          <span data-shown={isCopied}>Copied</span>
        </span>
      </Button>
      <span className={styles.liveRegion} role="status">
        {isCopied ? "Link copied" : ""}
      </span>
    </div>
  );
}
