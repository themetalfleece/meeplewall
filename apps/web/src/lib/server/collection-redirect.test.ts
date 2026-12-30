import { describe, expect, it } from "vitest";
import { redirectToCollection } from "./collection-redirect";

async function redirectFor(uId: string): Promise<Response> {
  return redirectToCollection({ params: Promise.resolve({ uId }) });
}

describe("redirectToCollection", () => {
  it("permanently redirects a plain name to its shelf", async () => {
    const response = await redirectFor("alice");

    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe("/u/alice");
  });

  it("keeps a name that needs encoding encoded", async () => {
    const response = await redirectFor("first%20last");

    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe("/u/first%20last");
  });

  it("passes an invalid name through for the shelf to reject", async () => {
    const response = await redirectFor("%3Cscript%3E");

    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe("/u/%3Cscript%3E");
  });

  it("re-encodes a malformed escape rather than throwing", async () => {
    const response = await redirectFor("%E0%A4%A");

    expect(response.status).toBe(308);
    expect(response.headers.get("Location")).toBe("/u/%25E0%25A4%25A");
  });
});
