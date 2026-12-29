// @vitest-environment jsdom
import { Mesh, type Object3D, ShaderLib } from "three";
import { describe, expect, it } from "vitest";
import { patchSeamShader } from "../material/seamShader.js";
import type { ShaderSource } from "../material/shaderPatch.js";
import { BagModel } from "../model/BagModel.js";
import { CylinderModel } from "../model/CylinderModel.js";
import { layoutPackage } from "../model/packageLayout.js";
import type { PackageShape } from "../types.js";
import { patchCardShader } from "./cardSurface.js";

const CARD_COLORS = {
  sideColor: "#c4473d",
  edgeColor: "#762b25",
  isTitleCard: true,
};

function physical(): ShaderSource {
  return {
    vertexShader: ShaderLib.physical.vertexShader,
    fragmentShader: ShaderLib.physical.fragmentShader,
  };
}

function modelOf(shape: PackageShape): CylinderModel | BagModel {
  const layout = layoutPackage({
    shape,
    size: { width: 130, height: 180, depth: 50 },
    coverAspect: 0.75,
    titleCardFront: true,
  });
  if (layout.kind === "round-tin" || layout.kind === "tube") {
    return new CylinderModel({ layout });
  }
  if (layout.kind === "foil-bag" || layout.kind === "pouch") {
    return new BagModel({ layout });
  }
  throw new Error(`Expected a cylinder or a bag, got ${layout.kind}`);
}

/** Every material the model's meshes draw with. */
function materialsOf(object: Object3D): unknown[] {
  const materials: unknown[] = [];
  object.traverse((child) => {
    if (child instanceof Mesh) {
      materials.push(
        ...(Array.isArray(child.material) ? child.material : [child.material])
      );
    }
  });
  return materials;
}

describe("patchCardShader", () => {
  it("draws the colour at the card's tone after the lit result and before tone mapping", () => {
    const shader = physical();
    patchCardShader(shader);
    const { fragmentShader } = shader;
    const lit = fragmentShader.indexOf("#include <opaque_fragment>");
    const card = fragmentShader.indexOf("if (uCardFace > 0.5)");

    expect(fragmentShader).toContain("uniform float uCardFace;");
    expect(fragmentShader).toContain("uniform float uCardExposure;");
    expect(lit).toBeGreaterThan(-1);
    expect(card).toBeGreaterThan(lit);
    expect(
      fragmentShader.indexOf("#include <tonemapping_fragment>")
    ).toBeGreaterThan(card);
    expect(fragmentShader).toContain("cardRadiance(diffuseColor.rgb");
  });

  it("goes on after a tube's or a tin's seams, keeping them", () => {
    const shader = physical();
    patchSeamShader({ shader, seams: [0.6] });
    patchCardShader(shader);

    expect(shader.fragmentShader).toContain("uniform float uHalfHeight;");
    expect(shader.fragmentShader).toContain("uniform float uCardFace;");
  });
});

describe("The card treatment of round tins, tubes and bags", () => {
  const shapes: PackageShape[] = [
    { kind: "round-tin", diameter: 130, height: 50 },
    { kind: "tube", diameter: 80, height: 300 },
    { kind: "foil-bag" },
    {
      kind: "pouch",
      cutout: "/cutouts/pouch.webp",
      outline: {
        aspect: 0.8,
        points: [
          [0, 0],
          [1, 0],
          [1, 1],
        ],
      },
    },
  ];

  for (const shape of shapes) {
    it(`draws every surface of a ${shape.kind} at the card's colour behind a title card, and lit otherwise`, () => {
      const model = modelOf(shape);

      const drawn = materialsOf(model.object);
      expect(new Set(drawn)).toEqual(new Set(model.card.materials));
      for (const material of model.card.materials) {
        expect(material.customProgramCacheKey()).toContain("|meeplewall-card");
      }

      model.paint(CARD_COLORS);
      expect(model.card.shown).toBe(true);

      model.paint({ sideColor: "#7a3b2e", edgeColor: "#49231b" });
      expect(model.card.shown).toBe(false);
      model.dispose();
    });
  }

  it("keeps a tin's seam program apart from a plain one", () => {
    const model = modelOf({ kind: "round-tin", diameter: 130, height: 50 });
    const keys = model.card.materials.map((material) =>
      material.customProgramCacheKey()
    );

    expect(keys.some((key) => key.startsWith("meeplewall-seams:"))).toBe(true);
    model.dispose();
  });
});
