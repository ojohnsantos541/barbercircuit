import { QueryClient } from "@tanstack/react-query";

/**
 * Keep recently visited screens warm while still revalidating frequently.
 * Dynamic appointment/availability queries opt out with staleTime: 0.
 */
export function createAppQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        staleTime: 10_000,
        gcTime: 10 * 60_000,
      },
    },
  });
}
