import { describe, expect, it } from "vitest";
import {
  draggedSheetPx,
  durationMs,
  releaseVelocity,
  settleTransition,
  sheetHeightPx,
  sheetHeightText,
  sheetIndexAfterKey,
  sheetIndexAfterTap,
  sheetOffsetPx,
  sheetSettleOf,
  sheetShownPx,
} from "./GameSheet.data";

/** A phone's window: its heights at 35%, 60% and 92% are 280, 480 and 736 px. */
const VIEWPORT_PX = 800;

describe("sheetHeightPx", () => {
  it("takes 35%, 60% and 92% of the window's height", () => {
    expect(sheetHeightPx({ index: 0, viewportPx: VIEWPORT_PX })).toBe(280);
    expect(sheetHeightPx({ index: 1, viewportPx: VIEWPORT_PX })).toBe(480);
    expect(sheetHeightPx({ index: 2, viewportPx: VIEWPORT_PX })).toBe(736);
  });
});

describe("draggedSheetPx", () => {
  it("follows the pointer one to one between the heights", () => {
    expect(
      draggedSheetPx({
        startShownPx: 480,
        dragPx: 100,
        viewportPx: VIEWPORT_PX,
      })
    ).toBe(380);
    expect(
      draggedSheetPx({
        startShownPx: 480,
        dragPx: -200,
        viewportPx: VIEWPORT_PX,
      })
    ).toBe(680);
  });

  it("follows a fifth of a pull past the top height, and never past its box", () => {
    expect(
      draggedSheetPx({
        startShownPx: 736,
        dragPx: -100,
        viewportPx: VIEWPORT_PX,
      })
    ).toBe(756);
    expect(
      draggedSheetPx({
        startShownPx: 736,
        dragPx: -2000,
        viewportPx: VIEWPORT_PX,
      })
    ).toBe(800);
  });

  it("starts from where the sheet showed, past the top height too", () => {
    expect(
      draggedSheetPx({
        startShownPx: 100,
        dragPx: -10,
        viewportPx: VIEWPORT_PX,
      })
    ).toBe(110);
    expect(
      draggedSheetPx({ startShownPx: 756, dragPx: 0, viewportPx: VIEWPORT_PX })
    ).toBe(756);
    expect(
      draggedSheetPx({
        startShownPx: 756,
        dragPx: 100,
        viewportPx: VIEWPORT_PX,
      })
    ).toBe(736);
  });

  it("goes no lower than the window's foot", () => {
    expect(
      draggedSheetPx({
        startShownPx: 280,
        dragPx: 900,
        viewportPx: VIEWPORT_PX,
      })
    ).toBe(0);
  });
});

describe("sheetOffsetPx", () => {
  it("translates the sheet's box down by what does not show", () => {
    expect(sheetOffsetPx({ shownPx: 480, viewportPx: VIEWPORT_PX })).toBe(320);
  });

  it("is undone by sheetShownPx", () => {
    expect(sheetShownPx({ offsetPx: 320, viewportPx: VIEWPORT_PX })).toBe(480);
  });
});

describe("releaseVelocity", () => {
  it("measures the pointer's speed over its last 100 ms, down positive", () => {
    expect(
      releaseVelocity([
        { y: 0, time: 0 },
        { y: 100, time: 400 },
        { y: 150, time: 450 },
        { y: 200, time: 500 },
      ])
    ).toBe(1);
  });

  it("is still for a pointer with one move or none", () => {
    expect(releaseVelocity([])).toBe(0);
    expect(releaseVelocity([{ y: 10, time: 5 }])).toBe(0);
  });
});

describe("sheetSettleOf", () => {
  it("settles a slow release at the nearest height", () => {
    expect(
      sheetSettleOf({
        startShownPx: 480,
        shownPx: 400,
        velocity: 0.1,
        viewportPx: VIEWPORT_PX,
      })
    ).toEqual({ kind: "height", index: 1 });
    expect(
      sheetSettleOf({
        startShownPx: 480,
        shownPx: 640,
        velocity: -0.1,
        viewportPx: VIEWPORT_PX,
      })
    ).toEqual({ kind: "height", index: 2 });
    expect(
      sheetSettleOf({
        startShownPx: 480,
        shownPx: 250,
        velocity: 0,
        viewportPx: VIEWPORT_PX,
      })
    ).toEqual({ kind: "height", index: 0 });
  });

  it("closes a pull released more than 48 px below the lowest height", () => {
    expect(
      sheetSettleOf({
        startShownPx: 480,
        shownPx: 231,
        velocity: 0,
        viewportPx: VIEWPORT_PX,
      })
    ).toEqual({ kind: "close" });
  });

  it("keeps a pull below the lowest height open when the pointer was on its way back up", () => {
    const pulled = { startShownPx: 480, viewportPx: VIEWPORT_PX };

    expect(sheetSettleOf({ ...pulled, shownPx: 150, velocity: -0.2 })).toEqual({
      kind: "height",
      index: 0,
    });
    expect(sheetSettleOf({ ...pulled, shownPx: 150, velocity: -0.05 })).toEqual(
      { kind: "close" }
    );
  });

  it("keeps a sheet caught low in its slide open, unless the drag pulls it lower", () => {
    const caught = { startShownPx: 160, viewportPx: VIEWPORT_PX };

    expect(sheetSettleOf({ ...caught, shownPx: 180, velocity: -0.5 })).toEqual({
      kind: "height",
      index: 0,
    });
    expect(sheetSettleOf({ ...caught, shownPx: 111, velocity: 0 })).toEqual({
      kind: "close",
    });
    expect(
      sheetSettleOf({
        startShownPx: 30,
        shownPx: 0,
        velocity: 0,
        viewportPx: VIEWPORT_PX,
      })
    ).toEqual({ kind: "close" });
  });

  it("carries a flick down to the next height below, and closes it from the lowest", () => {
    expect(
      sheetSettleOf({
        startShownPx: 480,
        shownPx: 470,
        velocity: 0.5,
        viewportPx: VIEWPORT_PX,
      })
    ).toEqual({ kind: "height", index: 0 });
    expect(
      sheetSettleOf({
        startShownPx: 480,
        shownPx: 270,
        velocity: 0.5,
        viewportPx: VIEWPORT_PX,
      })
    ).toEqual({ kind: "close" });
  });

  it("carries a flick up to the next height above, the top at most", () => {
    expect(
      sheetSettleOf({
        startShownPx: 480,
        shownPx: 490,
        velocity: -0.5,
        viewportPx: VIEWPORT_PX,
      })
    ).toEqual({ kind: "height", index: 2 });
    expect(
      sheetSettleOf({
        startShownPx: 480,
        shownPx: 300,
        velocity: -0.5,
        viewportPx: VIEWPORT_PX,
      })
    ).toEqual({ kind: "height", index: 1 });
    expect(
      sheetSettleOf({
        startShownPx: 480,
        shownPx: 760,
        velocity: -0.5,
        viewportPx: VIEWPORT_PX,
      })
    ).toEqual({ kind: "height", index: 2 });
  });
});

describe("sheetIndexAfterKey", () => {
  it("steps up on Up and down on Down, stopping at the ends", () => {
    expect(sheetIndexAfterKey({ key: "ArrowUp", index: 1 })).toBe(2);
    expect(sheetIndexAfterKey({ key: "ArrowUp", index: 2 })).toBe(2);
    expect(sheetIndexAfterKey({ key: "ArrowDown", index: 1 })).toBe(0);
    expect(sheetIndexAfterKey({ key: "ArrowDown", index: 0 })).toBe(0);
  });

  it("leaves every other key to the page", () => {
    expect(sheetIndexAfterKey({ key: "Enter", index: 1 })).toBeNull();
  });
});

describe("sheetIndexAfterTap", () => {
  it("steps up and wraps from the top to the lowest", () => {
    expect(sheetIndexAfterTap(0)).toBe(1);
    expect(sheetIndexAfterTap(1)).toBe(2);
    expect(sheetIndexAfterTap(2)).toBe(0);
  });
});

describe("sheetHeightText", () => {
  it("says the height in percent of the screen", () => {
    expect(sheetHeightText(1)).toBe("Game sheet at 60% of the screen");
  });
});

describe("durationMs", () => {
  it("reads a CSS time in seconds or milliseconds, and nothing else as none", () => {
    expect(durationMs("0.32s")).toBe(320);
    expect(durationMs("320ms, 0.12s")).toBe(320);
    expect(durationMs("0s")).toBe(0);
    expect(durationMs("")).toBe(0);
  });
});

describe("settleTransition", () => {
  it("starts at the pointer's speed: its curve's first slope over the way and the time", () => {
    // 1 px a ms over 320 ms is 320 px, of 640 to go: a slope of 0.5, a fifth of the time in.
    expect(
      settleTransition({ towardPxPerMs: 1, distancePx: 640, settleMs: 320 })
    ).toBe("transform 320ms cubic-bezier(0.2, 0.100, 0, 1)");
  });

  it("takes less time, and never overshoots, for a pointer faster than the curve can start", () => {
    expect(
      settleTransition({ towardPxPerMs: 5, distancePx: 200, settleMs: 320 })
    ).toBe("transform 200ms cubic-bezier(0.2, 1.000, 0, 1)");
    expect(
      settleTransition({ towardPxPerMs: 5, distancePx: 20, settleMs: 320 })
    ).toBe("transform 120ms cubic-bezier(0.2, 1.000, 0, 1)");
  });

  it.each([
    { why: "a pointer held still", towardPxPerMs: 0, settleMs: 320 },
    { why: "a pointer moving away", towardPxPerMs: -1, settleMs: 320 },
    { why: "reduced motion", towardPxPerMs: 1, settleMs: 0 },
  ])(
    "leaves the sheet to its own transition for $why",
    ({ towardPxPerMs, settleMs }) => {
      expect(
        settleTransition({ towardPxPerMs, distancePx: 200, settleMs })
      ).toBeNull();
    }
  );
});
