// @vitest-environment jsdom
import { act, createRef, StrictMode } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { mountGameBox } from "../scene/mountGameBox.js";
import type {
  GameBoxInput,
  GameBoxOptions,
  GameBoxStepper,
  ViewKey,
} from "../types.js";
import { GameBox } from "./GameBox.component.js";

vi.mock("../scene/mountGameBox.js", () => ({ mountGameBox: vi.fn() }));

const mountMock = vi.mocked(mountGameBox);
const update = vi.fn<(game: GameBoxInput) => void>();
const unmount = vi.fn<() => void>();
const step = vi.fn<(action: ViewKey) => void>();
const restartSwing = vi.fn<() => void>();

const firstGame: GameBoxInput = {
  size: { width: 270, height: 310, depth: 90 },
  covers: { front: "/first/cover.webp" },
  sideColor: "#182828",
  edgeColor: "#0e1818",
};
const secondGame: GameBoxInput = {
  ...firstGame,
  covers: { front: "/second/cover.webp" },
};

let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  vi.useFakeTimers();
  mountMock.mockReturnValue({ update, step, restartSwing, unmount });
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  vi.clearAllMocks();
  mountMock.mockReset();
  update.mockReset();
  step.mockReset();
  vi.useRealTimers();
});

/** Runs the frame and then the task the hook waits for before it mounts. */
function paint() {
  act(() => {
    vi.advanceTimersToNextFrame();
  });
  act(() => {
    vi.runOnlyPendingTimers();
  });
}

function renderStrict({
  game,
  options,
}: {
  game: GameBoxInput;
  options?: GameBoxOptions;
}) {
  act(() => {
    root.render(
      <StrictMode>
        <GameBox game={game} options={options ?? {}} />
      </StrictMode>
    );
  });
}

function render({
  game,
  options,
}: {
  game: GameBoxInput;
  options?: GameBoxOptions;
}) {
  act(() => {
    root.render(
      <GameBox game={game} options={options ?? {}} className="box" />
    );
  });
}

function renderAndPaint(props: {
  game: GameBoxInput;
  options?: GameBoxOptions;
}) {
  render(props);
  paint();
}

describe("useGameBox", () => {
  it("mounts once into the rendered container with the first game and options", () => {
    const options = { yaw: 0.3 };
    renderAndPaint({ game: firstGame, options });

    expect(mountMock).toHaveBeenCalledTimes(1);
    expect(mountMock).toHaveBeenCalledWith({
      element: container.querySelector(".box"),
      game: firstGame,
      options: { ...options, onFailure: expect.any(Function) },
    });
  });

  it("hands the keyboard and slowness options to the mount as given, and passes failures on", () => {
    const onFailure = vi.fn();
    const options: GameBoxOptions = {
      keyboard: { label: "Catan box", description: "Arrow keys turn it." },
      titleCardFont: "Comfortaa, sans-serif",
      onFailure,
      onSlow: vi.fn(),
    };
    renderAndPaint({ game: firstGame, options });

    expect(mountMock).toHaveBeenCalledWith({
      element: container.querySelector(".box"),
      game: firstGame,
      options: { ...options, onFailure: expect.any(Function) },
    });
    mountMock.mock.calls[0]?.[0].options?.onFailure?.("context-lost");
    expect(onFailure).toHaveBeenCalledExactlyOnceWith(
      "context-lost",
      undefined
    );
  });

  it("keeps the first mount's callbacks when new ones arrive", () => {
    const first = vi.fn();
    const second = vi.fn();
    renderAndPaint({ game: firstGame, options: { onFailure: first } });
    render({ game: firstGame, options: { onFailure: second } });

    expect(mountMock).toHaveBeenCalledTimes(1);
    mountMock.mock.calls[0]?.[0].options?.onFailure?.("context-lost");
    expect(first).toHaveBeenCalledOnce();
    expect(second).not.toHaveBeenCalled();
  });

  it("mounts a title-card game like any other", () => {
    const carded: GameBoxInput = {
      ...firstGame,
      covers: {
        front: {
          name: "Catan",
          year: 1995,
          background: "#c4473d",
          ink: "#fff",
        },
      },
    };
    renderAndPaint({ game: carded });
    expect(mountMock.mock.calls[0]?.[0].game).toBe(carded);
  });

  it("pushes a new game through update without remounting", () => {
    renderAndPaint({ game: firstGame });
    render({ game: secondGame });

    expect(mountMock).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenLastCalledWith(secondGame);
    expect(unmount).not.toHaveBeenCalled();
  });

  it("reads options only on mount", () => {
    renderAndPaint({ game: firstGame, options: { yaw: 0.3 } });
    render({ game: firstGame, options: { yaw: 1.2 } });

    expect(mountMock).toHaveBeenCalledTimes(1);
  });

  it("unmounts the renderer when the component unmounts", () => {
    renderAndPaint({ game: firstGame });
    act(() => root.unmount());

    expect(unmount).toHaveBeenCalledTimes(1);
    root = createRoot(container);
  });

  it("reports a game the scene cannot lay out, with what it threw, instead of throwing out of the effect", () => {
    const thrown = new RangeError("A box dimension is zero.");
    mountMock.mockImplementation(() => {
      throw thrown;
    });
    const onFailure = vi.fn();

    render({ game: firstGame, options: { onFailure } });

    expect(() => paint()).not.toThrow();
    expect(onFailure).toHaveBeenCalledExactlyOnceWith("scene-failed", thrown);
  });

  it("reports the failure once when a strict-mode remount throws again", () => {
    mountMock.mockImplementation(() => {
      throw new Error("A box dimension is zero.");
    });
    const onFailure = vi.fn();
    renderStrict({ game: firstGame, options: { onFailure } });
    paint();

    expect(onFailure).toHaveBeenCalledOnce();
  });

  it("reports a missing WebGL once when a strict-mode remount runs", () => {
    mountMock.mockImplementation(({ options }) => {
      options?.onFailure?.("no-webgl");
      return { update, step, restartSwing, unmount };
    });
    const onFailure = vi.fn();
    renderStrict({ game: firstGame, options: { onFailure } });
    paint();

    expect(mountMock).toHaveBeenCalledOnce();
    expect(onFailure).toHaveBeenCalledExactlyOnceWith("no-webgl", undefined);
  });

  it("passes only the first failure on when a later one follows it", () => {
    mountMock.mockImplementation(({ options }) => {
      options?.onFailure?.("no-webgl");
      return { update, step, restartSwing, unmount };
    });
    const onFailure = vi.fn();
    renderAndPaint({ game: firstGame, options: { onFailure } });
    update.mockImplementationOnce(() => {
      throw new RangeError("A box dimension is zero.");
    });
    render({ game: secondGame, options: { onFailure } });

    expect(onFailure).toHaveBeenCalledExactlyOnceWith("no-webgl", undefined);
  });

  it("tears the box down and reports it, with what it threw, when an update cannot be laid out", () => {
    const onFailure = vi.fn();
    renderAndPaint({ game: firstGame, options: { onFailure } });
    const thrown = new RangeError("A box dimension is zero.");
    update.mockImplementationOnce(() => {
      throw thrown;
    });

    expect(() =>
      render({ game: secondGame, options: { onFailure } })
    ).not.toThrow();
    expect(onFailure).toHaveBeenCalledExactlyOnceWith("scene-failed", thrown);
    expect(unmount).toHaveBeenCalledOnce();
    render({ game: firstGame, options: { onFailure } });
    expect(update).toHaveBeenCalledOnce();
  });

  it("leaves exactly one live renderer after a strict-mode remount", () => {
    renderStrict({ game: firstGame });
    paint();

    expect(mountMock.mock.calls.length - unmount.mock.calls.length).toBe(1);
  });

  it("passes a step through its ref to the mounted box", () => {
    const stepper = createRef<GameBoxStepper>();
    act(() => {
      root.render(<GameBox game={firstGame} ref={stepper} />);
    });
    paint();

    stepper.current?.step("tilt-up");

    expect(step).toHaveBeenCalledExactlyOnceWith("tilt-up");
  });

  it("passes a restart of the swing through its ref to the mounted box", () => {
    const stepper = createRef<GameBoxStepper>();
    act(() => {
      root.render(<GameBox game={firstGame} ref={stepper} />);
    });
    paint();

    stepper.current?.restartSwing();

    expect(restartSwing).toHaveBeenCalledOnce();
  });

  it("steps nothing once an update that cannot be laid out tore the box down", () => {
    const stepper = createRef<GameBoxStepper>();
    act(() => {
      root.render(<GameBox game={firstGame} ref={stepper} />);
    });
    paint();
    update.mockImplementationOnce(() => {
      throw new RangeError("A box dimension is zero.");
    });
    act(() => {
      root.render(<GameBox game={secondGame} ref={stepper} />);
    });

    stepper.current?.step("reset");

    expect(stepper.current).not.toBeNull();
    expect(step).not.toHaveBeenCalled();
  });

  it("does not mount in the commit that rendered the container", () => {
    render({ game: firstGame });
    expect(mountMock).not.toHaveBeenCalled();

    act(() => {
      vi.advanceTimersToNextFrame();
    });
    expect(mountMock).not.toHaveBeenCalled();

    act(() => {
      vi.runOnlyPendingTimers();
    });
    expect(mountMock).toHaveBeenCalledOnce();
  });

  it("never mounts a box unmounted before its mount ran", () => {
    render({ game: firstGame });
    act(() => root.unmount());
    act(() => {
      vi.runAllTimers();
    });

    expect(mountMock).not.toHaveBeenCalled();
    expect(unmount).not.toHaveBeenCalled();
    root = createRoot(container);
  });

  it("never mounts a box unmounted between the frame and the task", () => {
    render({ game: firstGame });
    act(() => {
      vi.advanceTimersToNextFrame();
    });
    act(() => root.unmount());
    act(() => {
      vi.runAllTimers();
    });

    expect(mountMock).not.toHaveBeenCalled();
    root = createRoot(container);
  });

  it("mounts once through a strict-mode double effect", () => {
    renderStrict({ game: firstGame });
    act(() => {
      vi.runAllTimers();
    });

    expect(mountMock).toHaveBeenCalledOnce();
    expect(unmount).not.toHaveBeenCalled();
  });

  it("mounts the latest game when one arrives before the mount runs", () => {
    render({ game: firstGame });
    render({ game: secondGame });
    paint();

    expect(mountMock).toHaveBeenCalledOnce();
    expect(mountMock.mock.calls[0]?.[0].game).toBe(secondGame);
    expect(update).not.toHaveBeenCalled();
  });

  it("steps nothing before the box mounts", () => {
    const stepper = createRef<GameBoxStepper>();
    act(() => {
      root.render(<GameBox game={firstGame} ref={stepper} />);
    });

    stepper.current?.step("reset");

    expect(stepper.current).not.toBeNull();
    expect(step).not.toHaveBeenCalled();
  });
});
