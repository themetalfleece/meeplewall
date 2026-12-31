/** Where removal requests and legal questions go. */
export const LEGAL_EMAIL = "legal@meeplewall.com";

/** The BGG account a removal request is sent to, from the account it concerns. */
export const BGG_OPERATOR = "themetalfleece";

/** Links out of the site, kept in one place so a moved URL is one edit. */
export const externalLinks = {
  bggHome: "https://boardgamegeek.com",
  bggGame: (bggId: number) => `https://boardgamegeek.com/boardgame/${bggId}`,
  /** Any kind of thing BGG lists, for an id it lists as something other than a board game. */
  bggThing: (bggId: number) => `https://boardgamegeek.com/thing/${bggId}`,
  /** A designer's page, for a credit's id. */
  bggDesigner: (designerId: number) =>
    `https://boardgamegeek.com/boardgamedesigner/${designerId}`,
  /** A publisher's page, for a credit's id. */
  bggPublisher: (publisherId: number) =>
    `https://boardgamegeek.com/boardgamepublisher/${publisherId}`,
  bggCollection: (username: string) =>
    `https://boardgamegeek.com/collection/user/${encodeURIComponent(username)}`,
  bggOperator: `https://boardgamegeek.com/user/${BGG_OPERATOR}`,
  bggPrivacy: "https://boardgamegeek.com/privacy",
  turnstilePrivacy: "https://www.cloudflare.com/turnstile-privacy-policy/",
  bggXmlApiTerms: "https://boardgamegeek.com/wiki/page/XML_API_Terms_of_Use",
  sourceCode: "https://github.com/themetalfleece/meeplewall",
  legalEmail: `mailto:${LEGAL_EMAIL}`,
};

/** The button from a collection or a game to the same one on BoardGameGeek. */
export const VIEW_ON_BGG_LABEL = "View on BoardGameGeek";
