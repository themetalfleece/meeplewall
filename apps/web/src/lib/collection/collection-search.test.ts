import { describe, expect, it } from "vitest";
import {
  normaliseSearchText,
  searchGames,
  searchTags,
} from "./collection-search";

const COOPERATIVE = { id: 2023, name: "Cooperative Game" };
const DECK_BUILDING = { id: 2664, name: "Deck, Bag, and Pool Building" };
const AREA_MAJORITY = { id: 2080, name: "Area Majority / Influence" };
const PAPER_AND_PENCIL = { id: 2055, name: "Paper-and-Pencil" };
const DICE = { id: 2072, name: "Dice Rolling" };
const ROLL_AND_MOVE = { id: 2035, name: "Roll / Spin and Move" };
const TAGS = [
  ROLL_AND_MOVE,
  COOPERATIVE,
  DECK_BUILDING,
  AREA_MAJORITY,
  PAPER_AND_PENCIL,
  DICE,
];

const PANDEMIC = { name: "Pandemic", tagIds: [COOPERATIVE.id] };
const DOMINION = { name: "Dominion", tagIds: [DECK_BUILDING.id] };
const EL_GRANDE = { name: "El Grande", tagIds: [AREA_MAJORITY.id] };
const WELCOME_TO = {
  name: "Welcome To...",
  tagIds: [PAPER_AND_PENCIL.id],
};
const CARCASSONNE = { name: "Carcassonne", tagIds: [AREA_MAJORITY.id] };
const CATAN = { name: "CATAN", tagIds: [DICE.id] };
const SEVEN = { name: "7 Wonders", tagIds: [] };
const NINO = { name: "El Niño", tagIds: [] };
const COUP = { name: "Coup", tagIds: [] };
const SPIDER = { name: "Spider-Man", tagIds: [] };
const GAMES = [
  PANDEMIC,
  DOMINION,
  EL_GRANDE,
  WELCOME_TO,
  CARCASSONNE,
  CATAN,
  SEVEN,
  NINO,
  COUP,
  SPIDER,
];

function namesFor(search: string): string[] {
  return searchGames({ games: GAMES, tags: TAGS, search }).map(
    ({ name }) => name
  );
}

function tagsFor(search: string): string[] {
  return searchTags({ tags: TAGS, search }).map(({ name }) => name);
}

describe("normaliseSearchText", () => {
  it("drops case and accents", () => {
    expect(normaliseSearchText("Café ÉLAN Ñandú")).toBe("cafe elan nandu");
  });
});

describe("searchGames", () => {
  it("returns every game for a blank search", () => {
    expect(namesFor("  ")).toHaveLength(GAMES.length);
  });

  it("finds a name by any part of it, whatever its case, accents and punctuation", () => {
    expect(namesFor("ssonn")).toEqual(["Carcassonne"]);
    expect(namesFor("nino")).toEqual(["El Niño"]);
    expect(namesFor("spiderman")).toEqual(["Spider-Man"]);
    expect(namesFor("spider man")).toEqual(["Spider-Man"]);
  });

  it.each([
    "co-op",
    "coop",
    "co op",
    "cooperative game",
    "Cooperative",
    "games cooperative",
  ])("finds the cooperative games by %s", (search) => {
    expect(namesFor(search)).toEqual(["Pandemic"]);
  });

  it.each([
    ["deck building", "Dominion"],
    ["deckbuilder", "Dominion"],
    ["area control", "El Grande"],
    ["roll and write", "Welcome To..."],
    ["roll & write", "Welcome To..."],
  ])("finds the tag players call %s", (search, name) => {
    expect(namesFor(search)).toContain(name);
  });

  it("keeps finding a player's name for a tag while it is typed", () => {
    for (const search of ["deckb", "deckbui", "deckbuild", "deckbuilder"]) {
      expect(namesFor(search)).toEqual(["Dominion"]);
    }
    expect(namesFor("area con")).toEqual(["El Grande", "Carcassonne"]);
  });

  it("finds BGG's own names too while the text could still become a player's name", () => {
    for (const search of ["roll a", "roll and", "roll and m"]) {
      expect(tagsFor(search)).toContain("Roll / Spin and Move");
    }
    expect(tagsFor("roll and")).toContain("Paper-and-Pencil");
  });

  it("reads no more than the start of a very long search", () => {
    const unread = `${" ".repeat(100)}zzzz`;

    expect(namesFor(`catan${unread}`)).toEqual(["CATAN"]);
    expect(tagsFor(`dice${unread}`)).toEqual(["Dice Rolling"]);
    expect(namesFor("q".repeat(15_000))).toEqual([]);
  });

  it("looks in the tags from three letters on, so one key shows no crowd", () => {
    expect(namesFor("di")).toEqual([]);
    expect(namesFor("dic")).toEqual(["CATAN"]);
  });

  it.each([
    ["carcasonne", "Carcassonne"],
    ["pandemci", "Pandemic"],
    ["catna", "CATAN"],
    ["dominoin", "Dominion"],
    ["coperative", "Pandemic"],
    ["cooperatvie game", "Pandemic"],
  ])("forgives the typo in %s", (search, name) => {
    expect(namesFor(search)).toEqual([name]);
  });

  it("brings no near miss while a game matches as typed", () => {
    // "Coup" is one letter from "coop", which a tag matches as typed.
    expect(namesFor("coop")).not.toContain("Coup");
  });

  it("forgives nothing in a short word or a number", () => {
    expect(namesFor("cxt")).toEqual([]);
    expect(namesFor("8 wonders")).toEqual([]);
    expect(namesFor("7 wondres")).toEqual(["7 Wonders"]);
  });

  it("finds nothing for text no game is near", () => {
    expect(namesFor("zzzzzz")).toEqual([]);
    expect(namesFor("!!!")).toEqual([]);
  });
});

describe("searchTags", () => {
  it("lists every tag for a blank search", () => {
    expect(tagsFor("")).toHaveLength(TAGS.length);
  });

  it("finds a tag by the start of any word, from the first letter", () => {
    expect(tagsFor("p")).toEqual([
      "Deck, Bag, and Pool Building",
      "Paper-and-Pencil",
    ]);
    expect(tagsFor("co-op")).toEqual(["Cooperative Game"]);
  });

  it("forgives a typo when nothing matches as typed", () => {
    expect(tagsFor("dcie rolling")).toEqual(["Dice Rolling"]);
    expect(tagsFor("qqqq")).toEqual([]);
  });
});
