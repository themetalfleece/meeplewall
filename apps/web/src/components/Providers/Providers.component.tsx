"use client";

import { QueryClientProvider } from "@tanstack/react-query";
import { RetryStatus } from "@/components/RetryStatus/RetryStatus.component";
import { TurnstileProvider } from "@/components/Turnstile/Turnstile.component";
import { getQueryClient } from "@/lib/live/query-client";
import type { ProvidersProps } from "./Providers.types";

/**
 * Client-side context every page shares: the TanStack Query client, the Turnstile bot check
 * with its token getter, and the live region that says an error page's retry is running.
 */
export function Providers({ children }: ProvidersProps) {
  return (
    <QueryClientProvider client={getQueryClient()}>
      <TurnstileProvider>
        <RetryStatus>{children}</RetryStatus>
      </TurnstileProvider>
    </QueryClientProvider>
  );
}
