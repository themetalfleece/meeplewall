/**
 * The value of `name` from the environment, which the package script loads
 * from this app's `.env.local` or takes from the shell.
 *
 * @throws Error naming the variable when it is unset or empty.
 */
export function requireVariable(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === "") {
    throw new Error(
      `${name} is not set. Copy apps/sync-worker/.env.example to apps/sync-worker/.env.local, or set it in the shell.`
    );
  }

  return value;
}
