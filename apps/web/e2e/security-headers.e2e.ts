import { type APIResponse, expect, test } from "@playwright/test";
import { SEED_GAME, SEED_USERNAME, UNREACHABLE_ORIGIN } from "./fixtures";

// The security headers as the standalone server sends them on each kind of answer: pages, a route
// handler, the sitemap, public files, and the proxy's own redirects, 404s and 503s. The server is a
// production build, so HSTS is among them.

const SECURITY_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "x-frame-options": "DENY",
  "permissions-policy":
    "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  "content-security-policy":
    "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'",
  "strict-transport-security": "max-age=86400",
};

const storedGamePath = `/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`;

function expectSecurityHeaders(response: APIResponse): void {
  expect(response.headers()).toEqual(expect.objectContaining(SECURITY_HEADERS));
}

test.describe("on the seeded server", () => {
  for (const { path, status } of [
    { path: "/", status: 200 },
    { path: storedGamePath, status: 200 },
    {
      path: `/u/${SEED_USERNAME}/g/${SEED_GAME.bggId}-${SEED_GAME.slug}`,
      status: 200,
    },
    { path: `/api/game-fetch/${SEED_GAME.bggId}`, status: 200 },
    { path: "/sitemap.xml", status: 200 },
    { path: "/sw.js", status: 200 },
    { path: "/manifest.webmanifest", status: 200 },
    { path: "/offline", status: 200 },
    { path: `${storedGamePath}/opengraph-image`, status: 200 },
    { path: `/g/${SEED_GAME.bggId}`, status: 308 },
    { path: `/u/${SEED_USERNAME.toUpperCase()}`, status: 307 },
    { path: "/g/foo", status: 404 },
  ]) {
    test(`sends the security headers on ${path} (${status})`, async ({
      request,
    }) => {
      const response = await request.get(path, { maxRedirects: 0 });

      expect(response.status()).toBe(status);
      expectSecurityHeaders(response);
    });
  }
});

test.describe("on the server whose database is unreachable", () => {
  test("sends the security headers on the proxy's 503", async ({ request }) => {
    const response = await request.get(
      `${UNREACHABLE_ORIGIN}/u/${SEED_USERNAME}`,
      { maxRedirects: 0 }
    );

    expect(response.status()).toBe(503);
    expectSecurityHeaders(response);
  });
});
