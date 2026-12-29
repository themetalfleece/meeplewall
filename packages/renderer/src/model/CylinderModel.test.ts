// @vitest-environment jsdom
import { Group, PerspectiveCamera, Texture, Vector2, Vector3 } from "three";
import { afterEach, describe, expect, it } from "vitest";
import { frontFacingYaw } from "../motion/motionMath.js";
import { DEFAULT_CAMERA } from "../scene/GameBoxScene.js";
import type { RoundTinShape } from "../types.js";
import { CylinderModel } from "./CylinderModel.js";
import { layoutPackage } from "./packageLayout.js";

/** The lid's material and vertices sit in the cylinder's second geometry group. */
const LID_GROUP = 1;

const built: CylinderModel[] = [];

afterEach(() => {
  for (const model of built) model.dispose();
  built.length = 0;
});

/** A point in an image, in fractions of its size measured from its top left. */
interface ImagePoint {
  x: number;
  y: number;
}

/**
 * Builds a round tin showing a texture, stands it on a turntable at the scene's
 * rest yaw, and returns the image point the lid's rim samples at the top and at
 * the right of the default view.
 */
function lidEdgesFromDefaultView(shape: RoundTinShape): {
  top: ImagePoint;
  right: ImagePoint;
} {
  const layout = layoutPackage({
    shape,
    size: { width: 130, height: 130, depth: 50 },
    coverAspect: 1,
    titleCardFront: false,
  });
  if (layout.kind !== "round-tin") throw new Error("Expected a round tin");
  const model = new CylinderModel({ layout });
  built.push(model);
  model.showArtwork({
    artwork: "front",
    texture: new Texture(document.createElement("canvas")),
  });

  const map = model.object.material[LID_GROUP]?.map;
  if (!map) throw new Error("The lid shows no texture");
  map.updateMatrix();

  const turntable = new Group();
  turntable.rotation.y = frontFacingYaw(DEFAULT_CAMERA);
  turntable.add(model.object);
  turntable.updateMatrixWorld(true);

  const camera = new PerspectiveCamera();
  camera.position.set(DEFAULT_CAMERA.x, DEFAULT_CAMERA.y, DEFAULT_CAMERA.z);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld(true);
  const screenRight = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  const screenUp = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);

  const { geometry } = model.object;
  const group = geometry.groups[LID_GROUP];
  const index = geometry.getIndex();
  if (!group || !index) throw new Error("The cylinder has no indexed lid");
  const positions = geometry.getAttribute("position");
  const uvs = geometry.getAttribute("uv");

  let top = { reach: Number.NEGATIVE_INFINITY, vertex: 0 };
  let right = { reach: Number.NEGATIVE_INFINITY, vertex: 0 };
  for (let offset = 0; offset < group.count; offset += 1) {
    const vertex = index.getX(group.start + offset);
    const world = new Vector3()
      .fromBufferAttribute(positions, vertex)
      .applyMatrix4(model.object.matrixWorld);
    const upReach = world.dot(screenUp);
    const rightReach = world.dot(screenRight);
    if (upReach > top.reach) top = { reach: upReach, vertex };
    if (rightReach > right.reach) right = { reach: rightReach, vertex };
  }

  const sampled = (vertex: number): ImagePoint => {
    const uv = new Vector2(uvs.getX(vertex), uvs.getY(vertex)).applyMatrix3(
      map.matrix
    );
    // A texture's v runs up from the image's bottom row.
    return { x: uv.x, y: 1 - uv.y };
  };
  return { top: sampled(top.vertex), right: sampled(right.vertex) };
}

function expectPoint(actual: ImagePoint, expected: ImagePoint): void {
  expect(actual.x).toBeCloseTo(expected.x);
  expect(actual.y).toBeCloseTo(expected.y);
}

const TIN: RoundTinShape = { kind: "round-tin", diameter: 130, height: 45 };

describe("CylinderModel round tin lid", () => {
  it("shows the image upright from the default view: its top at the top, its right at the right", () => {
    const { top, right } = lidEdgesFromDefaultView(TIN);

    expectPoint(top, { x: 0.5, y: 0 });
    expectPoint(right, { x: 1, y: 0.5 });
  });

  it("keeps a lid crop upright, centred on the crop's circle", () => {
    const { top, right } = lidEdgesFromDefaultView({
      ...TIN,
      lidCrop: { centerX: 0.3, centerY: 0.4, radius: 0.2 },
    });

    expectPoint(top, { x: 0.3, y: 0.2 });
    expectPoint(right, { x: 0.5, y: 0.4 });
  });

  it("shows the texture it is given, so an uploaded lid is not uploaded again", () => {
    const layout = layoutPackage({
      shape: TIN,
      size: { width: 130, height: 130, depth: 50 },
      coverAspect: 1,
      titleCardFront: false,
    });
    if (layout.kind !== "round-tin") throw new Error("Expected a round tin");
    const model = new CylinderModel({ layout });
    built.push(model);
    const texture = new Texture(document.createElement("canvas"));
    texture.needsUpdate = true;
    const uploaded = texture.source.version;

    model.showArtwork({ artwork: "front", texture });
    expect(model.object.material[LID_GROUP]?.map).toBe(texture);
    expect(texture.source.version).toBe(uploaded);
  });
});
