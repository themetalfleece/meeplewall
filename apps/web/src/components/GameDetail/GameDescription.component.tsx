import { Fragment } from "react";
import styles from "./GameDetail.module.css";
import type {
  DescriptionBlockProps,
  GameDescriptionProps,
} from "./GameDetail.types";

function DescriptionBlockView({ block }: DescriptionBlockProps) {
  if (block.kind === "paragraph") {
    return (
      <p>
        {block.lines.map((line, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the lines are fixed text in a fixed order
          <Fragment key={index}>
            {index > 0 && <br />}
            {line}
          </Fragment>
        ))}
      </p>
    );
  }
  if (block.kind === "bullets") {
    return (
      <ul>
        {block.items.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the items are fixed text in a fixed order
          <li key={index}>{item}</li>
        ))}
      </ul>
    );
  }
  if (block.kind === "numbered") {
    return (
      <ol>
        {block.items.map((item, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the items are fixed text in a fixed order
          <li key={index} value={item.number}>
            {item.text}
          </li>
        ))}
      </ol>
    );
  }

  const unknownBlock: never = block;
  throw new Error(`Unknown description block: ${JSON.stringify(unknownBlock)}`);
}

/**
 * A game's description in a reading layout, its paragraphs, line breaks and lists as BGG wrote
 * them. Every block renders as text, so markup in the description shows as written.
 */
export function GameDescription({ blocks }: GameDescriptionProps) {
  return (
    <div className={styles.description}>
      {blocks.map((block, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: the blocks are fixed text in a fixed order
        <DescriptionBlockView key={index} block={block} />
      ))}
    </div>
  );
}
