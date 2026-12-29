import { QueryClient } from "@tanstack/react-query";

let browserQueryClient: QueryClient | undefined;

/**
 * A start request made offline fails at once, so the page says so and offers it again. By default
 * it would wait with nothing said, then send itself whenever the connection returned.
 */
function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: { mutations: { networkMode: "always" } },
  });
}

/**
 * A fresh client per server render, so requests never share cached data, and one client for
 * the life of the browser tab.
 */
export function getQueryClient(): QueryClient {
  if (typeof window === "undefined") {
    return createQueryClient();
  }
  browserQueryClient ??= createQueryClient();

  return browserQueryClient;
}
