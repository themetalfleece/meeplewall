// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { RangeSlider } from "./RangeSlider.component";

function ignoreChange() {
  // The markup is all these tests read.
}

function weightText({ thumb, value }: { thumb: "min" | "max"; value: number }) {
  return thumb === "min" ? `weight from ${value}` : `weight to ${value}`;
}

function renderSlider({ disabled = false }: { disabled?: boolean } = {}) {
  const container = document.createElement("div");
  container.innerHTML = renderToStaticMarkup(
    <RangeSlider
      id="weight"
      label="Weight"
      summary="1.5 to 3"
      hint="BGG's complexity scale."
      min={1}
      max={5}
      step={0.5}
      value={{ min: 1.5, max: 3 }}
      onValueChange={ignoreChange}
      thumbLabels={{ min: "Lowest weight", max: "Highest weight" }}
      valueText={weightText}
      disabled={disabled}
    />
  );

  return container;
}

function thumbs(container: HTMLElement): HTMLInputElement[] {
  return [
    ...container.querySelectorAll<HTMLInputElement>('input[type="range"]'),
  ];
}

describe("RangeSlider", () => {
  it("names the pair by its visible legend and shows the range", () => {
    const container = renderSlider();
    const group = container.querySelector("fieldset");

    expect(group?.querySelector("legend")?.textContent).toBe("Weight");
    expect(group?.textContent).toContain("1.5 to 3");
  });

  it("draws two native sliders with their names, values and steps", () => {
    const [low, high] = thumbs(renderSlider());

    expect(low?.getAttribute("aria-label")).toBe("Lowest weight");
    expect(low?.getAttribute("aria-valuetext")).toBe("weight from 1.5");
    expect(low?.value).toBe("1.5");
    expect(high?.getAttribute("aria-label")).toBe("Highest weight");
    expect(high?.getAttribute("aria-valuetext")).toBe("weight to 3");
    expect(high?.value).toBe("3");
    for (const thumb of [low, high]) {
      expect(thumb?.getAttribute("min")).toBe("1");
      expect(thumb?.getAttribute("max")).toBe("5");
      expect(thumb?.getAttribute("step")).toBe("0.5");
    }
  });

  it("reads the hint with each thumb", () => {
    const container = renderSlider();

    for (const thumb of thumbs(container)) {
      const hintId = thumb.getAttribute("aria-describedby") ?? "";
      expect(container.querySelector(`#${hintId}`)?.textContent).toBe(
        "BGG's complexity scale."
      );
    }
  });

  it("disables both thumbs on request, and neither otherwise", () => {
    expect(
      thumbs(renderSlider({ disabled: true })).map((thumb) => thumb.disabled)
    ).toEqual([true, true]);
    expect(thumbs(renderSlider()).map((thumb) => thumb.disabled)).toEqual([
      false,
      false,
    ]);
  });
});

describe("RangeSlider's track", () => {
  beforeAll(() => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  });

  afterEach(() => {
    document.body.replaceChildren();
    vi.restoreAllMocks();
  });

  /** Renders a live slider on a 100 px track, and returns the track and the changes it reports. */
  function renderLive({ disabled = false }: { disabled?: boolean } = {}) {
    const onValueChange = vi.fn();
    const container = document.createElement("div");
    document.body.append(container);
    const root = createRoot(container);
    act(() => {
      root.render(
        <RangeSlider
          id="weight"
          label="Weight"
          summary="2 to 3"
          min={1}
          max={5}
          step={0.5}
          value={{ min: 2, max: 3 }}
          onValueChange={onValueChange}
          thumbLabels={{ min: "Lowest weight", max: "Highest weight" }}
          valueText={weightText}
          disabled={disabled}
        />
      );
    });
    const track = container.querySelector<HTMLDivElement>(
      'input[type="range"]'
    )?.parentElement;
    if (track === null || track === undefined) {
      throw new Error("No track");
    }
    vi.spyOn(track, "getBoundingClientRect").mockReturnValue(
      new DOMRect(0, 0, 100, 24)
    );

    return { track, onValueChange };
  }

  function release({ target, clientX }: { target: Element; clientX: number }) {
    act(() => {
      target.dispatchEvent(
        new PointerEvent("pointerup", { bubbles: true, clientX, button: 0 })
      );
    });
  }

  it("moves the nearer thumb to a tap on the track, snapped to the step", () => {
    const { track, onValueChange } = renderLive();

    release({ target: track, clientX: 88 });
    expect(onValueChange).toHaveBeenLastCalledWith({ min: 2, max: 4.5 });

    release({ target: track, clientX: 3 });
    expect(onValueChange).toHaveBeenLastCalledWith({ min: 1, max: 3 });
  });

  it("reports nothing for a tap where a thumb already sits", () => {
    const { track, onValueChange } = renderLive();

    release({ target: track, clientX: 25 });

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("leaves a release on a thumb to the thumb", () => {
    const { track, onValueChange } = renderLive();

    const thumb = track.querySelector("input");
    if (thumb === null) {
      throw new Error("No thumb");
    }
    release({ target: thumb, clientX: 88 });

    expect(onValueChange).not.toHaveBeenCalled();
  });

  it("takes no tap while disabled", () => {
    const { track, onValueChange } = renderLive({ disabled: true });

    release({ target: track, clientX: 88 });

    expect(onValueChange).not.toHaveBeenCalled();
  });
});

/** A slider that keeps the range it reports, as a caller does. */
function ignoreRange() {
  // Most tests read only the thumbs.
}

/** The slider's range as state, telling `onReport` of each change. */
function useReportedRange({
  start,
  onReport,
}: {
  start: { min: number; max: number };
  onReport: (range: { min: number; max: number }) => void;
}) {
  const [range, setRange] = useState(start);

  function handleValueChange(next: { min: number; max: number }) {
    onReport(next);
    setRange(next);
  }

  return { range, handleValueChange };
}

function LiveSlider({
  scale,
  start,
  onReport = ignoreRange,
}: {
  scale: { min: number; max: number };
  start: { min: number; max: number };
  onReport?: ((range: { min: number; max: number }) => void) | undefined;
}) {
  const { range, handleValueChange } = useReportedRange({ start, onReport });

  return (
    <RangeSlider
      id="scale"
      label="Scale"
      summary={`${range.min} to ${range.max}`}
      min={scale.min}
      max={scale.max}
      step={0.5}
      value={range}
      onValueChange={handleValueChange}
      thumbLabels={{ min: "Lowest", max: "Highest" }}
      valueText={weightText}
    />
  );
}

describe("RangeSlider's joined thumbs", () => {
  beforeAll(() => {
    Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
  });

  afterEach(() => {
    document.body.replaceChildren();
  });

  function renderJoined({
    scale,
    at,
    onReport,
  }: {
    scale: { min: number; max: number };
    at: number;
    onReport?: (range: { min: number; max: number }) => void;
  }) {
    const container = document.createElement("div");
    document.body.append(container);
    act(() => {
      createRoot(container).render(
        <LiveSlider
          scale={scale}
          start={{ min: at, max: at }}
          onReport={onReport}
        />
      );
    });
    const [low, high] = thumbs(container);
    if (low === undefined || high === undefined) {
      throw new Error("No thumbs");
    }

    return { container, low, high };
  }

  /** Sets a thumb's value as the browser does, through the native setter React watches. */
  function setNative({
    thumb,
    value,
  }: {
    thumb: HTMLInputElement;
    value: number;
  }) {
    const setter = Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value"
    )?.set;
    setter?.call(thumb, String(value));
    thumb.dispatchEvent(new Event("input", { bubbles: true }));
  }

  /** Moves a thumb as a pointer drag does: pressed, then moved. */
  function drag({ thumb, value }: { thumb: HTMLInputElement; value: number }) {
    act(() => {
      thumb.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      setNative({ thumb, value });
    });
  }

  /** Steps a focused thumb one step down, as ArrowLeft does: key down, the value, key up. */
  function arrowLeft(thumb: HTMLInputElement) {
    act(() => {
      thumb.focus();
      thumb.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "ArrowLeft" })
      );
      setNative({ thumb, value: Number(thumb.value) - 0.5 });
      thumb.dispatchEvent(
        new KeyboardEvent("keyup", { bubbles: true, key: "ArrowLeft" })
      );
    });
  }

  function release(thumb: HTMLInputElement) {
    act(() => {
      thumb.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    });
  }

  it.each([
    { name: "weight", scale: { min: 1, max: 5 }, at: 3 },
    { name: "rating", scale: { min: 1, max: 10 }, at: 5.5 },
  ])(
    "widens down from the joined thumbs at the $name scale's midpoint, all through the drag",
    ({ scale, at }) => {
      const { low, high } = renderJoined({ scale, at });

      drag({ thumb: high, value: at - 0.5 });
      drag({ thumb: high, value: at - 1 });

      expect(low.value).toBe(String(at - 1));
      expect(high.value).toBe(String(at));
    }
  );

  it.each([
    { name: "weight", scale: { min: 1, max: 5 }, at: 3 },
    { name: "rating", scale: { min: 1, max: 10 }, at: 5.5 },
  ])(
    "widens up from the joined thumbs at the $name scale's midpoint, all through the drag",
    ({ scale, at }) => {
      const { low, high } = renderJoined({ scale, at });

      drag({ thumb: low, value: at + 0.5 });
      drag({ thumb: low, value: at + 1 });

      expect(low.value).toBe(String(at));
      expect(high.value).toBe(String(at + 1));
    }
  );

  it("moves only the focused thumb by keyboard, so a blocked high thumb stays put", () => {
    const { low, high } = renderJoined({ scale: { min: 1, max: 5 }, at: 3 });

    arrowLeft(high);
    expect([low.value, high.value]).toEqual(["3", "3"]);

    arrowLeft(low);
    expect([low.value, high.value]).toEqual(["2.5", "3"]);
  });

  it("reports nothing for a key that cannot move its thumb", () => {
    const onReport = vi.fn();
    const { high } = renderJoined({
      scale: { min: 1, max: 5 },
      at: 3,
      onReport,
    });

    arrowLeft(high);

    expect(onReport).not.toHaveBeenCalled();
  });

  it("ends a handed-over drag when the pointer is cancelled", () => {
    const { low, high } = renderJoined({ scale: { min: 1, max: 5 }, at: 3 });

    drag({ thumb: high, value: 2.5 });
    act(() => {
      high.dispatchEvent(new Event("pointercancel", { bubbles: true }));
    });
    arrowLeft(high);

    expect([low.value, high.value]).toEqual(["2.5", "2.5"]);
  });

  it("gives each thumb its own moves again once the handed-over drag is released", () => {
    const { low, high } = renderJoined({ scale: { min: 1, max: 5 }, at: 3 });
    drag({ thumb: high, value: 2 });
    release(high);

    drag({ thumb: high, value: 4 });

    expect(low.value).toBe("2");
    expect(high.value).toBe("4");
  });
});
