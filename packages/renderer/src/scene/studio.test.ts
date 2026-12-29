import { Scene, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { addTurnFill, placeTurnFill, STUDIO_CAMERA } from "./studio.js";

/** The turn fill's intensity with the camera swung `degrees` round the box from where it rests. */
function intensityAt(degrees: number): number {
  const light = addTurnFill(new Scene());
  const cameraPosition = new Vector3(
    STUDIO_CAMERA.x,
    STUDIO_CAMERA.y,
    STUDIO_CAMERA.z
  ).applyAxisAngle(new Vector3(0, 1, 0), (degrees * Math.PI) / 180);
  placeTurnFill({ light, cameraPosition });
  expect(light.position.distanceTo(cameraPosition)).toBeCloseTo(0);
  return light.intensity;
}

describe("placeTurnFill", () => {
  it("adds nothing where the camera rests or near it", () => {
    expect(intensityAt(0)).toBe(0);
    expect(intensityAt(30)).toBe(0);
    expect(intensityAt(-30)).toBe(0);
  });

  it("brightens as the camera goes round to the back, on either side", () => {
    expect(intensityAt(90)).toBeGreaterThan(0);
    expect(intensityAt(-90)).toBeCloseTo(intensityAt(90));
    expect(intensityAt(180)).toBeGreaterThan(intensityAt(90));
  });
});
