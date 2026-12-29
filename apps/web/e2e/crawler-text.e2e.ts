import { expect, test } from "@playwright/test";
import { WALL_SWITCH_LABELS } from "../src/components/CollectionWall/CollectionWall.constants";
import {
  CONTEXT_LOST_LINE,
  FLAT_LINES,
  SWITCH_LABELS,
} from "../src/components/GameBoxViewer/GameBoxViewer.constants";
import { SEED_GAME, SEED_USERNAME } from "./fixtures";

// The page text a crawler reads in the served document, with no browser: everything outside its
// tags, `<style>` and `<script>`. The inlined stylesheet draws the box's unseen lines and labels,
// and the flight data repeats it, but neither is page text to a crawler.

const GOOGLEBOT =
  "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const storedGamePath = `/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`;

/** The document's text outside its tags, its styles and its scripts, with entities read back. */
function pageTextOf(html: string): string {
  return html
    .replaceAll(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/g, " ")
    .replaceAll(/<[^>]*>/g, " ")
    .replaceAll(/&#x([0-9a-f]+);/gi, (_entity, hex: string) =>
      String.fromCodePoint(Number.parseInt(hex, 16))
    )
    .replaceAll("&quot;", '"')
    .replaceAll("&amp;", "&");
}

for (const path of [
  storedGamePath,
  `/u/${SEED_USERNAME}`,
  `/u/${SEED_USERNAME}${storedGamePath}`,
]) {
  test(`puts none of the 3D box's lines or switch labels in ${path}'s page text`, async ({
    request,
  }) => {
    const response = await request.get(path, {
      maxRedirects: 0,
      headers: { "user-agent": GOOGLEBOT },
    });
    expect(response.status()).toBe(200);
    const html = await response.text();
    const text = pageTextOf(html);

    // The words are in the document only where the stylesheet draws them, a long line in two rows,
    // so a short one stands for them all.
    expect(html).toContain(CONTEXT_LOST_LINE);
    for (const words of [
      ...FLAT_LINES,
      ...SWITCH_LABELS,
      ...WALL_SWITCH_LABELS,
    ]) {
      expect(text, words).not.toContain(words);
    }
  });
}
