import { routes } from "@/lib/navigation/route-params";
import { absoluteUrl } from "@/lib/seo/sitemap";
import { boardGameLd, serialiseJsonLd } from "./GameJsonLd.data";
import type { GameJsonLdProps } from "./GameJsonLd.types";

/**
 * A stored game's schema.org `BoardGame` as one JSON-LD block, from the game the section has
 * already read. Its `url` is the game's canonical `/g/` address on the configured origin,
 * whichever route renders it. A plain `<script>`, which no browser runs: its JSON is escaped, as
 * the description is BGG's text.
 */
export function GameJsonLd({ game }: GameJsonLdProps) {
  const data = boardGameLd({
    game,
    canonicalUrl: absoluteUrl(
      routes.game({ bggId: game.bggId, name: game.name })
    ),
  });

  return (
    <script
      type="application/ld+json"
      // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD is text React would escape as HTML; `serialiseJsonLd` escapes every `<`, so it cannot close the element.
      dangerouslySetInnerHTML={{ __html: serialiseJsonLd(data) }}
    />
  );
}
