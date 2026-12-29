import { describe, expect, it } from "vitest";
import {
  canMoveShare,
  centredScrollTop,
  clampShare,
  DEFAULT_SHARE_LIMITS,
  dividerValueText,
  gameTitleId,
  parseSplitCookie,
  parseStoredShare,
  roundShare,
  shareAfterClick,
  shareAfterKey,
  shareLimitsOf,
  shareOfPaneWidth,
  splitCookieOf,
  splitShareRule,
  splitStyle,
} from "./CollectionSplit.data";

describe("shareLimitsOf", () => {
  it("allows the pane 30% to 70% of a room wide enough for both minimums", () => {
    expect(shareLimitsOf(2000)).toEqual({ min: 30, max: 70 });
  });

  it("raises the narrowest share so the pane keeps 420 px", () => {
    expect(shareLimitsOf(1000).min).toBeCloseTo(42);
  });

  it("lowers the widest share so the view keeps 280 px", () => {
    expect(shareLimitsOf(800).max).toBeCloseTo(65);
  });

  it("stops at 70% where the room is too narrow for both, a share the device keeps", () => {
    const limits = shareLimitsOf(500);

    expect(limits).toEqual({ min: 70, max: 70 });
    expect(parseStoredShare(String(limits.min))).toBe(70);
  });

  it.each([null, 0, -10])(
    "gives the default 30%% to 70%% for a room of %s",
    (roomPx) => {
      expect(shareLimitsOf(roomPx)).toEqual(DEFAULT_SHARE_LIMITS);
    }
  );
});

describe("shareLimitsOf at 1200 px", () => {
  it("gives the pane real travel in the room a 1200 px window leaves, kept to tenths inward", () => {
    const limits = shareLimitsOf(864);

    expect(limits).toEqual({ min: 48.7, max: 67.5 });
    expect(canMoveShare(limits)).toBe(true);
  });

  it("gives no travel where the room fits only the pane's 420 px", () => {
    expect(canMoveShare(shareLimitsOf(600))).toBe(false);
  });
});

describe("centredScrollTop", () => {
  it("puts the entry in the window's middle", () => {
    expect(
      centredScrollTop({
        scrollY: 100,
        viewportHeight: 800,
        coveredTop: 0,
        entryTop: 900,
        entryHeight: 200,
        splitBottom: 5000,
      })
    ).toBe(700);
  });

  it("never scrolls past where the split's end meets the window's foot, so the pane's top stays in sight", () => {
    expect(
      centredScrollTop({
        scrollY: 0,
        viewportHeight: 800,
        coveredTop: 0,
        entryTop: 1900,
        entryHeight: 200,
        splitBottom: 2200,
      })
    ).toBe(1400);
  });

  it("never scrolls above the page's top", () => {
    expect(
      centredScrollTop({
        scrollY: 0,
        viewportHeight: 800,
        coveredTop: 0,
        entryTop: 100,
        entryHeight: 100,
        splitBottom: 600,
      })
    ).toBe(0);
  });

  it("centres it under a pinned bar, its top first where it is the taller", () => {
    const place = {
      scrollY: 0,
      viewportHeight: 256,
      coveredTop: 56,
      entryTop: 900,
      splitBottom: null,
    };

    expect(centredScrollTop({ ...place, entryHeight: 100 })).toBe(794);
    expect(centredScrollTop({ ...place, entryHeight: 300 })).toBe(844);
  });
});

describe("clampShare", () => {
  const limits = { min: 30, max: 70 };

  it.each([
    [10, 30],
    [50, 50],
    [90, 70],
  ])("keeps %s at %s", (share, expected) => {
    expect(clampShare({ share, limits })).toBe(expected);
  });
});

describe("shareAfterKey", () => {
  const limits = { min: 30, max: 70 };

  it("widens the pane 5 points on Left and narrows it 5 on Right", () => {
    expect(shareAfterKey({ key: "ArrowLeft", share: 50, limits })).toBe(55);
    expect(shareAfterKey({ key: "ArrowRight", share: 50, limits })).toBe(45);
  });

  it("stops at the limits", () => {
    expect(shareAfterKey({ key: "ArrowLeft", share: 68, limits })).toBe(70);
    expect(shareAfterKey({ key: "ArrowRight", share: 32, limits })).toBe(30);
  });

  it("takes the pane to its narrowest on Home and its widest on End", () => {
    expect(shareAfterKey({ key: "Home", share: 50, limits })).toBe(30);
    expect(shareAfterKey({ key: "End", share: 50, limits })).toBe(70);
  });

  it.each(["ArrowUp", "ArrowDown", "Enter", "a"])("takes no %s", (key) => {
    expect(shareAfterKey({ key, share: 50, limits })).toBeNull();
  });
});

describe("shareAfterClick", () => {
  const limits = { min: 30, max: 70 };

  it("widens the pane 5 points for a click on the divider's left half, and narrows it for its right", () => {
    expect(
      shareAfterClick({ clientX: 9, middleX: 12, share: 50, limits })
    ).toBe(55);
    expect(
      shareAfterClick({ clientX: 15, middleX: 12, share: 50, limits })
    ).toBe(45);
  });

  it("stops at the limits", () => {
    expect(
      shareAfterClick({ clientX: 9, middleX: 12, share: 70, limits })
    ).toBe(70);
  });
});

describe("dividerValueText", () => {
  it("names the game panel and its share, rounded", () => {
    expect(dividerValueText(54.6)).toBe("Game panel 55%");
  });
});

describe("shareOfPaneWidth", () => {
  const limits = { min: 30, max: 70 };

  it("gives the pane's width as a share of the room, within the limits", () => {
    expect(shareOfPaneWidth({ paneWidthPx: 500, roomPx: 1000, limits })).toBe(
      50
    );
    expect(shareOfPaneWidth({ paneWidthPx: 100, roomPx: 1000, limits })).toBe(
      30
    );
    expect(shareOfPaneWidth({ paneWidthPx: 990, roomPx: 1000, limits })).toBe(
      70
    );
  });

  it("gives the default share for a room with no width", () => {
    expect(shareOfPaneWidth({ paneWidthPx: 500, roomPx: 0, limits })).toBe(50);
  });
});

describe("roundShare", () => {
  it("rounds to a tenth of a point", () => {
    expect(roundShare(38.649)).toBe(38.6);
    expect(roundShare(38.65)).toBe(38.7);
  });
});

describe("parseStoredShare", () => {
  it.each([
    ["30", 30],
    ["56.5", 56.5],
    ["70", 70],
  ])("reads %s as %s", (value, expected) => {
    expect(parseStoredShare(value)).toBe(expected);
  });

  it.each([null, "", " ", "29.9", "70.1", "wide", "NaN", "Infinity"])(
    "reads %s as no share",
    (value) => {
      expect(parseStoredShare(value)).toBeNull();
    }
  );
});

describe("parseSplitCookie", () => {
  it("reads the split's share among the page's cookies", () => {
    expect(parseSplitCookie("theme=dark; meeplewall-split=62.5; other=1")).toBe(
      62.5
    );
  });

  it.each([
    "",
    "theme=dark",
    "meeplewall-split=95",
    "meeplewall-split=",
    "xmeeplewall-split=50",
  ])("reads %j as no share", (cookies) => {
    expect(parseSplitCookie(cookies)).toBeNull();
  });
});

describe("splitCookieOf", () => {
  it("keeps the number alone for a year on every path, sent with same-site requests", () => {
    expect(splitCookieOf(41.26)).toBe(
      "meeplewall-split=41.3; Path=/; Max-Age=31536000; SameSite=Lax"
    );
  });
});

describe("splitShareRule", () => {
  it("sets the share the split inherits on the page's root", () => {
    expect(splitShareRule(62.5)).toBe(":root{--split-share:62.5}");
  });
});

describe("splitStyle", () => {
  it("hands the stylesheet the share, to a tenth of a point", () => {
    expect(splitStyle(38.649)).toEqual({ "--split-share": "38.6" });
  });
});

describe("gameTitleId", () => {
  it("names the game, so a hidden pane never lends its title", () => {
    expect(gameTitleId(822)).toBe("game-title-822");
  });
});
