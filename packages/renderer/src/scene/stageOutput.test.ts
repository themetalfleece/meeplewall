import {
  Color,
  type ColorRepresentation,
  CustomBlending,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PerspectiveCamera,
  Scene,
  ShaderLib,
  SrcAlphaFactor,
  WebGLRenderer,
  WebGLRenderTarget,
  ZeroFactor,
} from "three";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createStageShadowMaterial,
  DEFAULT_BACKGROUND,
  patchFloorShader,
  StageOutputPass,
  StageRenderPass,
  shadowReach,
} from "./stageOutput.js";

// Stands in for the renderer's clear colour state, which needs no WebGL context.
vi.mock("three", async (importOriginal) => {
  const actual = await importOriginal<typeof import("three")>();
  class ClearStateRenderer {
    readonly #clearColor = new actual.Color("#000000");
    #clearAlpha = 1;

    getClearColor(target: Color): Color {
      return target.copy(this.#clearColor);
    }

    getClearAlpha(): number {
      return this.#clearAlpha;
    }

    setClearColor(color: ColorRepresentation, alpha = 1): void {
      this.#clearColor.set(color);
      this.#clearAlpha = alpha;
    }

    setRenderTarget(): void {}
  }
  return { ...actual, WebGLRenderer: ClearStateRenderer };
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("StageRenderPass", () => {
  function renderPass({
    stageColor = "#fff1ec",
  }: {
    stageColor?: string;
  } = {}): {
    renderer: WebGLRenderer;
    during: { color: string; alpha: number };
  } {
    const renderer = new WebGLRenderer();
    renderer.setClearColor("#123456", 0.5);
    const during = { color: "", alpha: -1 };
    vi.spyOn(RenderPass.prototype, "render").mockImplementation(
      (passRenderer) => {
        during.color = passRenderer.getClearColor(new Color()).getHexString();
        during.alpha = passRenderer.getClearAlpha();
      }
    );
    const pass = new StageRenderPass({
      scene: new Scene(),
      camera: new PerspectiveCamera(),
      stageColor,
    });
    pass.render(
      renderer,
      new WebGLRenderTarget(1, 1),
      new WebGLRenderTarget(1, 1),
      0,
      false
    );
    return { renderer, during };
  }

  it("clears the scene to the stage colour with alpha 0", () => {
    const { during } = renderPass();
    expect(during.color).toBe(new Color("#fff1ec").getHexString());
    expect(during.alpha).toBe(0);
  });

  it("clears to the default stage colour for a colour it cannot read", () => {
    // three warns about the colour it cannot parse.
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const { during } = renderPass({ stageColor: "oklch(0.6 0.1 30)" });
    expect(during.color).toBe(new Color(DEFAULT_BACKGROUND).getHexString());
  });

  it("reads a named CSS colour", () => {
    const { during } = renderPass({ stageColor: "rebeccapurple" });
    expect(during.color).toBe("663399");
  });

  it("puts the renderer's clear colour and alpha back for the passes after it", () => {
    const { renderer } = renderPass();
    expect(renderer.getClearColor(new Color()).getHexString()).toBe(
      new Color("#123456").getHexString()
    );
    expect(renderer.getClearAlpha()).toBe(0.5);
  });
});

// The pass patches the installed three.js OutputShader, so an upgrade that
// rewrites the lines it targets fails here rather than in a browser.
describe("StageOutputPass", () => {
  it("keeps the colour read before tone mapping and its coverage", () => {
    const { fragmentShader } = new StageOutputPass().material;
    expect(fragmentShader).toContain("vec3 stageColor = gl_FragColor.rgb;");
    expect(fragmentShader).toContain(
      "float coverage = clamp( gl_FragColor.a, 0.0, 1.0 );"
    );
  });

  it("blends tone mapping in by coverage before the sRGB transfer", () => {
    const { fragmentShader } = new StageOutputPass().material;
    const blend = fragmentShader.indexOf(
      "gl_FragColor = vec4( mix( stageColor, gl_FragColor.rgb, coverage ), 1.0 );"
    );
    const toneMapping = fragmentShader.indexOf("ACESFilmicToneMapping(");
    const transfer = fragmentShader.indexOf("sRGBTransferOETF( gl_FragColor )");
    expect(toneMapping).toBeGreaterThan(-1);
    expect(blend).toBeGreaterThan(toneMapping);
    expect(transfer).toBeGreaterThan(blend);
  });
});

describe("createStageShadowMaterial", () => {
  it("darkens the colour under it but leaves the coverage alone", () => {
    const material = createStageShadowMaterial({
      opacity: 0.42,
      reach: shadowReach(1),
    });
    expect(material.opacity).toBe(0.42);
    expect(material.transparent).toBe(true);
    expect(material.blending).toBe(CustomBlending);
    expect(material.blendSrc).toBe(SrcAlphaFactor);
    expect(material.blendDst).toBe(OneMinusSrcAlphaFactor);
    expect(material.blendSrcAlpha).toBe(ZeroFactor);
    expect(material.blendDstAlpha).toBe(OneFactor);
  });
});

describe("shadowReach", () => {
  it("keeps the shadow whole near the package's foot and ends it a little past its footprint", () => {
    const { start, end } = shadowReach(1.5);
    expect(start).toBeLessThan(1.5);
    expect(end).toBeGreaterThan(1.5);
    // The camera sees about 2.2 units either side of the box's centre at rest.
    expect(end).toBeLessThan(2.2);
  });
});

describe("patchFloorShader", () => {
  it("fades the shadow by its distance from the floor's middle", () => {
    const shader = {
      vertexShader: ShaderLib.shadow.vertexShader,
      fragmentShader: ShaderLib.shadow.fragmentShader,
    };
    patchFloorShader(shader);
    expect(shader.vertexShader).toContain("vFloor = position.xy;");
    expect(shader.fragmentShader).toContain(
      "uniform ShadowReach uShadowReach;"
    );
    const drawn = shader.fragmentShader.indexOf("getShadowMask() ) );");
    const faded = shader.fragmentShader.indexOf("gl_FragColor.a *=");
    expect(drawn).toBeGreaterThan(-1);
    expect(faded).toBeGreaterThan(drawn);
  });
});
