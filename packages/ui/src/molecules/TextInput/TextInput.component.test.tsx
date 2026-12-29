// @vitest-environment jsdom

import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TextInput } from "./TextInput.component";

describe("TextInput", () => {
  let container: HTMLElement;
  let root: ReturnType<typeof createRoot>;

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  function renderField({
    value,
    onClear,
  }: {
    value: string;
    onClear?: () => void;
  }): void {
    act(() => {
      root.render(
        <TextInput
          id="q"
          label="Search names"
          value={value}
          onChange={vi.fn()}
          onClear={onClear}
        />
      );
    });
  }

  it("is named by its label", () => {
    renderField({ value: "" });

    expect(container.querySelector("input")?.labels?.[0]?.textContent).toBe(
      "Search names"
    );
  });

  it("offers to clear only a field that holds text, and puts focus back on it", () => {
    const onClear = vi.fn();
    renderField({ value: "", onClear });
    expect(container.querySelector("button")).toBeNull();

    renderField({ value: "catan", onClear });
    act(() => container.querySelector("button")?.click());

    expect(onClear).toHaveBeenCalledOnce();
    expect(document.activeElement).toBe(container.querySelector("input"));
  });

  it("offers no clear button where the caller takes none", () => {
    renderField({ value: "catan" });

    expect(container.querySelector("button")).toBeNull();
  });
});
