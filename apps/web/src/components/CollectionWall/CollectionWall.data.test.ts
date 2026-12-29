import { describe, expect, it } from "vitest";
import {
  CANCEL_3D_LABEL,
  CONTEXT_LOST_LINE,
  LOAD_FAILED_LINE,
  LOADING_3D_LINE,
  NO_WEBGL_LINE,
  SLOW_DEVICE_LINE,
  TRY_3D_LABEL,
} from "@/components/GameBoxViewer/GameBoxViewer.constants";
import type { CollectionBox } from "@/lib/collection/collection-box";
import {
  READY_3D_BOXES_LINE,
  SHOW_FLAT_COVERS_LABEL,
} from "./CollectionWall.constants";
import {
  WALL_LINE_SIZERS,
  wallBoxInputOf,
  wallCardOf,
  wallLine,
  wallRoomOf,
  wallSwitchLabel,
  wallViewOf,
} from "./CollectionWall.data";

const BOX: CollectionBox = {
  front: { kind: "cover", url: "/covers/13.webp", srcSet: undefined },
  model: {
    shape: { kind: "box" },
    size: { width: 229, height: 305, depth: 51 },
    coverAspect: 0.75,
    sideColor: "#7a3b2e",
    edgeColor: "#49231b",
  },
  frontWidthMm: 229,
  frontHeightMm: 305,
  spineWidthMm: 51,
  spineHeightMm: 305,
};

const CARD = { name: "CATAN", year: 1995, background: "#c4473d", ink: "#fff" };

describe("wallViewOf", () => {
  it("leaves 3D flat with its line when the wall's code did not load", () => {
    expect(
      wallViewOf({
        state: { kind: "3d", probe: true },
        load: { kind: "failed" },
      })
    ).toEqual({ kind: "2d", reason: "load-failed" });
    expect(
      wallViewOf({
        state: { kind: "3d", probe: true },
        load: { kind: "loading" },
      })
    ).toEqual({ kind: "3d", probe: true });
  });
});

describe("wallLine", () => {
  it("says the game page's line for no WebGL, slow, stopped and could not load", () => {
    expect(
      wallLine({ state: { kind: "2d", reason: "no-webgl" }, loadLine: "none" })
    ).toBe(NO_WEBGL_LINE);
    expect(
      wallLine({ state: { kind: "2d", reason: "slow" }, loadLine: "none" })
    ).toBe(SLOW_DEVICE_LINE);
    expect(
      wallLine({
        state: { kind: "2d", reason: "context-lost" },
        loadLine: "none",
      })
    ).toBe(CONTEXT_LOST_LINE);
    expect(
      wallLine({
        state: { kind: "2d", reason: "webgl-failed" },
        loadLine: "none",
      })
    ).toBe(CONTEXT_LOST_LINE);
    expect(
      wallLine({
        state: { kind: "2d", reason: "load-failed" },
        loadLine: "none",
      })
    ).toBe(LOAD_FAILED_LINE);
  });

  it("says nothing for flat covers the visitor chose", () => {
    expect(
      wallLine({ state: { kind: "2d", reason: "visitor" }, loadLine: "none" })
    ).toBeNull();
  });

  it("says 3D is loading, then that the boxes are ready", () => {
    const state = { kind: "3d", probe: false } as const;
    expect(wallLine({ state, loadLine: "loading" })).toBe(LOADING_3D_LINE);
    expect(wallLine({ state, loadLine: "ready" })).toBe(READY_3D_BOXES_LINE);
    expect(wallLine({ state, loadLine: "none" })).toBeNull();
  });

  it("holds room only for what can show in each state", () => {
    expect(
      wallRoomOf({ state: { kind: "checking" }, isForcedColors: false })
    ).toEqual({ holdsSwitchRoom: true, holdsLineRoom: true });
    expect(
      wallRoomOf({ state: { kind: "3d", probe: true }, isForcedColors: false })
    ).toEqual({ holdsSwitchRoom: true, holdsLineRoom: true });
    expect(
      wallRoomOf({
        state: { kind: "2d", reason: "no-webgl" },
        isForcedColors: false,
      })
    ).toEqual({ holdsSwitchRoom: false, holdsLineRoom: false });
    expect(
      wallRoomOf({
        state: { kind: "2d", reason: "slow" },
        isForcedColors: false,
      })
    ).toEqual({ holdsSwitchRoom: true, holdsLineRoom: false });
    expect(
      wallRoomOf({ state: { kind: "3d", probe: true }, isForcedColors: true })
    ).toEqual({ holdsSwitchRoom: false, holdsLineRoom: false });
  });
});

describe("WALL_LINE_SIZERS", () => {
  it("holds the longest line a view that can turn 3D may come to show, the slow device's verdict", () => {
    const longest = [...WALL_LINE_SIZERS].sort(
      (first, second) => second.length - first.length
    )[0];

    expect(longest).toBe(SLOW_DEVICE_LINE);
    expect(WALL_LINE_SIZERS).toContain(LOADING_3D_LINE);
    expect(WALL_LINE_SIZERS).toContain(CONTEXT_LOST_LINE);
    expect(WALL_LINE_SIZERS).toContain(LOAD_FAILED_LINE);
  });
});

describe("wallSwitchLabel", () => {
  it("offers flat covers once a box shows, to cancel 3D before, and 3D when flat", () => {
    const state = { kind: "3d", probe: true } as const;
    expect(wallSwitchLabel({ state, revealed: true })).toBe(
      SHOW_FLAT_COVERS_LABEL
    );
    expect(wallSwitchLabel({ state, revealed: false })).toBe(CANCEL_3D_LABEL);
    expect(
      wallSwitchLabel({
        state: { kind: "2d", reason: "slow" },
        revealed: false,
      })
    ).toBe(TRY_3D_LABEL);
  });

  it("hides the switch before the check and where there is no WebGL", () => {
    expect(
      wallSwitchLabel({ state: { kind: "checking" }, revealed: false })
    ).toBeNull();
    expect(
      wallSwitchLabel({
        state: { kind: "2d", reason: "no-webgl" },
        revealed: false,
      })
    ).toBeNull();
  });
});

describe("wallCardOf", () => {
  it("paints the card in the tokens' colours, once both are read", () => {
    const palette = {
      colors: new Map([
        ["--ds-shelf-owned", "#c4473d"],
        ["--ds-on-shelf-owned", "#fff"],
      ]),
      font: "Comfortaa",
    };
    const tokens = {
      background: "--ds-shelf-owned",
      ink: "--ds-on-shelf-owned",
    };

    expect(wallCardOf({ name: "CATAN", year: 1995, tokens, palette })).toEqual(
      CARD
    );
    expect(
      wallCardOf({
        name: "CATAN",
        year: 1995,
        tokens: { ...tokens, ink: "--ds-unset" },
        palette,
      })
    ).toBeNull();
  });
});

describe("wallBoxInputOf", () => {
  it("draws the slot's cover at its proportions, in the cover's side colours", () => {
    expect(
      wallBoxInputOf({
        box: BOX,
        imageSrc: "/covers/13.webp",
        card: CARD,
        view: "grid",
      })
    ).toEqual({
      game: {
        shape: { kind: "box" },
        size: { width: 229, height: 305, depth: 51 },
        covers: { front: "/covers/13.webp" },
        sideColor: "#7a3b2e",
        edgeColor: "#49231b",
        coverAspect: 0.75,
      },
      card: CARD,
      view: "grid",
    });
  });

  it.each([
    { kind: "foil-bag" },
    { kind: "tube", diameter: 80, height: 300 },
    { kind: "round-tin", diameter: 120, height: 40 },
  ] as const)(
    "stands a $kind as a plain box of its size in the spine view, and as it is in the others",
    (shape) => {
      const shapeIn = (view: "grid" | "spine") =>
        wallBoxInputOf({
          box: { ...BOX, model: { ...BOX.model, shape } },
          imageSrc: "/covers/13.webp",
          card: CARD,
          view,
        }).game;

      expect(shapeIn("spine").shape).toEqual({ kind: "box" });
      expect(shapeIn("spine").size).toEqual(BOX.model.size);
      expect(shapeIn("grid").shape).toEqual(shape);
    }
  );

  it("keeps a rectangular tin's corners in the spine view", () => {
    const { game } = wallBoxInputOf({
      box: { ...BOX, model: { ...BOX.model, shape: { kind: "rect-tin" } } },
      imageSrc: null,
      card: CARD,
      view: "spine",
    });

    expect(game.shape).toEqual({ kind: "rect-tin" });
  });

  it("draws the title card upright where the slot shows it", () => {
    const { game } = wallBoxInputOf({
      box: BOX,
      imageSrc: null,
      card: CARD,
      view: "column",
    });

    expect(game.covers.front).toEqual(CARD);
    expect(game.coverAspect).toBeUndefined();
  });
});
