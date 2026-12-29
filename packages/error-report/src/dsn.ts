/**
 * A Sentry DSN as the SDKs parse one: `https://<public key>@<host>/<project id>`, the key in word
 * characters (the SDK refuses a key with a hyphen). The key is public, but a value of any other
 * shape would leave reporting silently off, so each app refuses it where it reads its DSN: the web
 * build in `checkBuildEnvironment`, each worker in its env module.
 */
export function isSentryDsn(value: string): boolean {
  if (!URL.canParse(value)) {
    return false;
  }
  const url = new URL(value);

  return (
    (url.protocol === "https:" || url.protocol === "http:") &&
    /^\w+$/.test(url.username) &&
    /^\/(?:.+\/)?\d+$/.test(url.pathname)
  );
}
