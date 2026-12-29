import { describe, expect, it } from "vitest";
import { REST_BEFORE_SLEEP_MS, RenderLoopGate } from "./RenderLoopGate.js";

describe("RenderLoopGate", () => {
  it("keeps drawing while something moves", () => {
    const gate = new RenderLoopGate({ visible: true });
    gate.wake(0);
    expect(gate.afterFrame({ now: 10_000, active: true })).toBe(true);
    expect(gate.afterFrame({ now: 20_000, active: true })).toBe(true);
  });

  it("stops 3 seconds after the box comes to rest, and not before", () => {
    const gate = new RenderLoopGate({ visible: true });
    gate.wake(0);
    expect(gate.afterFrame({ now: 1_000, active: true })).toBe(true);
    expect(
      gate.afterFrame({ now: 1_000 + REST_BEFORE_SLEEP_MS - 1, active: false })
    ).toBe(true);
    expect(
      gate.afterFrame({ now: 1_000 + REST_BEFORE_SLEEP_MS, active: false })
    ).toBe(false);
  });

  it("counts a wake as movement, so a change at rest is drawn and then rests again", () => {
    const gate = new RenderLoopGate({ visible: true });
    gate.wake(0);
    expect(gate.afterFrame({ now: 5_000, active: false })).toBe(false);

    expect(gate.wake(6_000)).toBe(true);
    expect(gate.afterFrame({ now: 6_016, active: false })).toBe(true);
    expect(gate.afterFrame({ now: 9_000, active: false })).toBe(false);
  });

  it("does not draw while the tab is hidden, and draws again once it shows", () => {
    const gate = new RenderLoopGate({ visible: false });
    expect(gate.wake(0)).toBe(false);
    expect(gate.afterFrame({ now: 16, active: true })).toBe(false);

    gate.setVisible({ visible: true });
    expect(gate.wake(100)).toBe(true);
    expect(gate.afterFrame({ now: 116, active: true })).toBe(true);
  });

  it("stops while the box is off screen, even when it is moving", () => {
    const gate = new RenderLoopGate({ visible: true });
    gate.wake(0);
    gate.setOnScreen({ onScreen: false });
    expect(gate.canDraw).toBe(false);
    expect(gate.afterFrame({ now: 16, active: true })).toBe(false);
    expect(gate.wake(20)).toBe(false);

    gate.setOnScreen({ onScreen: true });
    expect(gate.wake(40)).toBe(true);
  });
});
