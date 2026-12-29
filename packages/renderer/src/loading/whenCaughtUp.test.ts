// @vitest-environment jsdom
import { WebGLRenderer } from "three";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { whenCaughtUp } from "./whenCaughtUp.js";

const SIGNALED = 0x9119;
const gpu = vi.hoisted(() => ({ passed: false, lost: false, deleted: 0 }));

class FakeContext {
  readonly SIGNALED = SIGNALED;
  fenceSync(): object {
    return {};
  }
  flush(): void {}
  isContextLost(): boolean {
    return gpu.lost;
  }
  getSyncParameter(): number {
    return gpu.passed ? SIGNALED : 0;
  }
  deleteSync(): void {
    gpu.deleted += 1;
  }
}

vi.mock("three", async (importOriginal) => ({
  ...(await importOriginal<typeof import("three")>()),
  WebGLRenderer: class {
    getContext(): FakeContext {
      return new FakeContext();
    }
  },
}));

beforeEach(() => {
  Object.assign(gpu, { passed: false, lost: false, deleted: 0 });
  vi.useFakeTimers();
  vi.stubGlobal("WebGL2RenderingContext", FakeContext);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function wait(): { onCaughtUp: () => void; cancel: () => void } {
  const onCaughtUp = vi.fn();
  const cancel = whenCaughtUp({ renderer: new WebGLRenderer(), onCaughtUp });
  return { onCaughtUp, cancel };
}

describe("whenCaughtUp", () => {
  it("calls back once, in a later task, when the browser reaches the fence", () => {
    const { onCaughtUp } = wait();
    vi.advanceTimersByTime(500);
    expect(onCaughtUp).not.toHaveBeenCalled();

    gpu.passed = true;
    expect(onCaughtUp).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);

    expect(onCaughtUp).toHaveBeenCalledOnce();
    expect(gpu.deleted).toBe(1);
  });

  it("does not wait for ever on a context that is lost", () => {
    const { onCaughtUp } = wait();
    gpu.lost = true;
    vi.advanceTimersByTime(500);
    expect(onCaughtUp).toHaveBeenCalledOnce();
  });

  it("calls no one once cancelled, and frees the fence", () => {
    const { onCaughtUp, cancel } = wait();
    cancel();
    gpu.passed = true;
    vi.advanceTimersByTime(500);
    expect(onCaughtUp).not.toHaveBeenCalled();
    expect(gpu.deleted).toBe(1);
  });
});
