import { describe, expect, it, vi } from "vitest";
import { DeviceVerdict } from "./DeviceVerdict";
import type { DeviceCheck } from "./GameBoxViewer.types";

describe("DeviceVerdict", () => {
  it("checks the device once, however many stores read it", () => {
    const inspect = vi.fn((): DeviceCheck => ({ webgl: false }));
    const verdict = new DeviceVerdict({ inspect });

    expect(verdict.read()).toEqual({ webgl: false });
    expect(verdict.read()).toEqual({ webgl: false });
    expect(inspect).toHaveBeenCalledTimes(1);
  });

  it("checks again after a check that gave no verdict", () => {
    const inspect = vi.fn((): DeviceCheck | null => null);
    const verdict = new DeviceVerdict({ inspect });

    expect(verdict.read()).toBeNull();
    inspect.mockReturnValue({ webgl: true, weak: false });

    expect(verdict.read()).toEqual({ webgl: true, weak: false });
    expect(verdict.read()).toEqual({ webgl: true, weak: false });
    expect(inspect).toHaveBeenCalledTimes(2);
  });
});
