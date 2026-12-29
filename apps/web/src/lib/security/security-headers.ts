/** One response header, in the shape `next.config.ts`'s `headers()` takes. */
export type SecurityHeader = { key: string; value: string };

/**
 * The policy holds no script, style or connect source: a nonce would make every page render per
 * request and end the static shells, and `inlineCss` and the JSON-LD block are inline. It only
 * stops the site being framed, a `<base>` tag moving its relative URLs, plugins, and a form
 * posting anywhere but here. Turnstile's iframe is one we frame, which `frame-ancestors` does not
 * govern.
 */
export const CONTENT_SECURITY_POLICY =
  "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'";

/**
 * Powerful features no page uses, denied to the page and every frame in it: the 3D box, the
 * install prompt and Turnstile need none of them.
 */
export const PERMISSIONS_POLICY =
  "camera=(), microphone=(), geolocation=(), payment=(), usb=()";

/**
 * One day while the site is new, since a browser holds the site to HTTPS for as long as it was last
 * told: raise it to two years (63072000) once HTTPS has proved stable. Without `includeSubDomains` or
 * `preload`, which would bind every other subdomain.
 */
export const STRICT_TRANSPORT_SECURITY = "max-age=86400";

/**
 * The security headers every response carries. `Strict-Transport-Security` is sent only from a
 * production build: a browser keeps it for the whole `max-age`, so a dev server on a trusted local
 * HTTPS hostname would leave that hostname HTTPS-only long after.
 */
export function securityHeaders({
  isProduction,
}: {
  isProduction: boolean;
}): SecurityHeader[] {
  const headers: SecurityHeader[] = [
    { key: "X-Content-Type-Options", value: "nosniff" },
    { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
    { key: "X-Frame-Options", value: "DENY" },
    { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
    { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
  ];
  if (isProduction) {
    headers.push({
      key: "Strict-Transport-Security",
      value: STRICT_TRANSPORT_SECURITY,
    });
  }

  return headers;
}
