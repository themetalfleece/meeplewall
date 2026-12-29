// @vitest-environment jsdom

import { act, startTransition } from "react";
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

const { push } = vi.hoisted(() => ({ push: vi.fn() }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

const { UsernameForm } = await import("./UsernameForm.component");

let container: HTMLDivElement;
let root: Root;

beforeAll(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  act(() => {
    root.render(<UsernameForm />);
  });
});

afterEach(() => {
  act(() => {
    root.unmount();
  });
  container.remove();
  vi.clearAllMocks();
});

function field(): HTMLInputElement {
  const input = container.querySelector("input");
  if (input === null) {
    throw new Error("The form has no field");
  }

  return input;
}

/** Types `value` as React reads it, through the native setter and an input event. */
function typeValue(value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value"
  )?.set;
  act(() => {
    setter?.call(field(), value);
    field().dispatchEvent(new Event("input", { bubbles: true }));
  });
}

function submit() {
  act(() => {
    container
      .querySelector("form")
      ?.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
}

describe("UsernameForm", () => {
  it.each([
    ["an empty", "  ", "Enter a BoardGameGeek username."],
    [
      "a malformed",
      "bad/name",
      "A BoardGameGeek username has up to 50 letters, digits, spaces, dots, dashes or underscores, and starts with a letter, digit or underscore.",
    ],
  ])(
    "says what is wrong next to the field for %s username, and stays on the page",
    (_case, value, message) => {
      typeValue(value);
      submit();

      const error = container.querySelector('[role="alert"]');
      expect(error?.textContent).toBe(message);
      expect(field().getAttribute("aria-invalid")).toBe("true");
      expect(field().getAttribute("aria-describedby")).toBe(error?.id);
      expect(document.activeElement).toBe(field());
      expect(push).not.toHaveBeenCalled();
    }
  );

  it("goes to the collection of a well-formed username", () => {
    typeValue("first last");
    submit();

    expect(push).toHaveBeenCalledWith("/u/first%20last");
    expect(container.querySelector('[role="alert"]')).toBeNull();
  });

  it("draws its button disabled and says so while the collection opens, keeping focus and taking no second submit", async () => {
    let land: () => void = () => undefined;
    const arrival = new Promise<void>((resolve) => {
      land = resolve;
    });
    push.mockImplementation(() => startTransition(async () => arrival));
    const button = container.querySelector("button");
    typeValue("alice");
    button?.focus();

    submit();
    submit();

    expect(push).toHaveBeenCalledOnce();
    expect(button?.getAttribute("aria-disabled")).toBe("true");
    expect(document.activeElement).toBe(button);
    expect(container.querySelector('[role="status"]')?.textContent).toBe(
      "Opening the collection."
    );

    await act(async () => {
      land();
    });
    expect(button?.hasAttribute("aria-disabled")).toBe(false);
    expect(container.querySelector('[role="status"]')?.textContent).toBe("");
  });
});
