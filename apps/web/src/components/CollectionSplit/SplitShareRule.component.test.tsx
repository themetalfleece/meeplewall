import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

/** The value of the visitor's split cookie, or undefined without one. */
const jar = vi.hoisted(() => {
  const state: { value: string | undefined } = { value: undefined };

  return state;
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      name === "meeplewall-split" && jar.value !== undefined
        ? { name, value: jar.value }
        : undefined,
  }),
}));

const { SplitShareRule } = await import("./SplitShareRule.component");

async function markup(): Promise<string> {
  const element = await SplitShareRule();

  return element === null ? "" : renderToStaticMarkup(element);
}

describe("SplitShareRule", () => {
  it("streams the cookie's share as the rule the split inherits", async () => {
    jar.value = "62.5";

    expect(await markup()).toBe("<style>:root{--split-share:62.5}</style>");
  });

  it.each([undefined, "95", "wide"])(
    "renders nothing for a cookie of %s",
    async (value) => {
      jar.value = value;

      expect(await markup()).toBe("");
    }
  );
});
