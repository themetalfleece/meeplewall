import { describe, expect, it } from "vitest";
import { securityHeaders } from "./security-headers";

const HEADERS_OF_EVERY_BUILD = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  {
    key: "Content-Security-Policy",
    value:
      "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  },
];

describe("securityHeaders", () => {
  it("adds HSTS to the shared headers in a production build", () => {
    expect(securityHeaders({ isProduction: true })).toEqual([
      ...HEADERS_OF_EVERY_BUILD,
      { key: "Strict-Transport-Security", value: "max-age=86400" },
    ]);
  });

  it("sends no HSTS outside a production build", () => {
    expect(securityHeaders({ isProduction: false })).toEqual(
      HEADERS_OF_EVERY_BUILD
    );
  });

  it("allows no script source, so the static shells stay static", () => {
    const policy = securityHeaders({ isProduction: true }).find(
      (header) => header.key === "Content-Security-Policy"
    );

    expect(policy?.value).not.toMatch(/script-src|default-src|nonce-/);
  });
});
