/** One block of a game's description, as the page lays it out. */
export type DescriptionBlock =
  | {
      kind: "paragraph";
      /** Each line of the paragraph, kept apart where BGG broke the line. */
      lines: string[];
    }
  | { kind: "bullets"; items: string[] }
  | {
      kind: "numbered";
      /** Each item with the number BGG wrote, so a list that skips or starts past 1 keeps it. */
      items: { number: number; text: string }[];
    };

/** A bullet BGG writes: `•`, which may touch its text, or `-` and `*`, which a space follows. */
const BULLET_LINE = /^(?:•\s*|[-*]\s+)(\S.*)$/u;

/**
 * A number of up to three digits and a full stop, then a space: `1. Setup`. A year that starts a
 * sentence ("1995. The year...") has four digits, and "2 players" has no full stop.
 */
const NUMBERED_LINE = /^(\d{1,3})\.\s+(\S.*)$/u;

type Line =
  | { kind: "text"; text: string }
  | { kind: "bullet"; text: string }
  | { kind: "numbered"; number: number; text: string };

function readLine(line: string): Line {
  const bullet = BULLET_LINE.exec(line);
  if (bullet?.[1] !== undefined) {
    return { kind: "bullet", text: bullet[1] };
  }
  const numbered = NUMBERED_LINE.exec(line);
  if (numbered?.[1] !== undefined && numbered[2] !== undefined) {
    return {
      kind: "numbered",
      number: Number(numbered[1]),
      text: numbered[2],
    };
  }

  return { kind: "text", text: line };
}

/** Adds `line` to the last block when it continues it, or starts a new block with it. */
function append({
  blocks,
  line,
}: {
  blocks: DescriptionBlock[];
  line: Line;
}): void {
  const last = blocks.at(-1);
  if (line.kind === "text") {
    if (last?.kind === "paragraph") {
      last.lines.push(line.text);
      return;
    }
    blocks.push({ kind: "paragraph", lines: [line.text] });
    return;
  }
  if (line.kind === "bullet") {
    if (last?.kind === "bullets") {
      last.items.push(line.text);
      return;
    }
    blocks.push({ kind: "bullets", items: [line.text] });
    return;
  }
  if (line.kind === "numbered") {
    const item = { number: line.number, text: line.text };
    if (last?.kind === "numbered") {
      last.items.push(item);
      return;
    }
    blocks.push({ kind: "numbered", items: [item] });
    return;
  }

  const unknownLine: never = line;
  throw new Error(`Unknown description line: ${JSON.stringify(unknownLine)}`);
}

/**
 * A game's stored plain-text description as blocks: a blank line ends a paragraph, a single line
 * break stays a break inside it, and a run of lines that each start with a bullet, or with a
 * number and a full stop, is a list, even a run of one. Every block holds text only, so nothing
 * in the description can reach the page as markup. Empty for a description of blank lines.
 */
export function descriptionBlocks(text: string): DescriptionBlock[] {
  const blocks: DescriptionBlock[] = [];
  const paragraphs = text.replace(/\r\n?/g, "\n").split(/\n\s*\n/);
  for (const paragraph of paragraphs) {
    const group: DescriptionBlock[] = [];
    for (const line of paragraph.split("\n")) {
      const trimmed = line.trim();
      if (trimmed !== "") {
        append({ blocks: group, line: readLine(trimmed) });
      }
    }
    blocks.push(...group);
  }

  return blocks;
}

/**
 * A game's description as plain text on one line: its lines and list items joined by spaces,
 * markers dropped. The page's metadata and its schema.org data both describe the game with it.
 */
export function flattenDescription(description: string): string {
  return descriptionBlocks(description)
    .flatMap((block) => blockText(block))
    .join(" ");
}

function blockText(block: DescriptionBlock): string[] {
  if (block.kind === "paragraph") {
    return block.lines;
  }
  if (block.kind === "bullets") {
    return block.items;
  }
  if (block.kind === "numbered") {
    return block.items.map((item) => item.text);
  }

  const unknownBlock: never = block;
  throw new Error(`Unknown description block: ${JSON.stringify(unknownBlock)}`);
}
