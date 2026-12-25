import { QueryCache, MutationCache, QueryClient } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, routerType } from "@trpc/client";
import { createTRPCOptionsProxy } from "@trpc/tanstack-react-query";
import type { AppRouter } from "../../../api/src/routers/index";
import { emitApiError, isUnauthorized } from "./errors";

export const apiUrl = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      retry: (failureCount, error) => (isUnauthorized(error) ? false : failureCount < 1),
    },
    mutations: {
      retry: false,
    },
  },
  queryCache: new QueryCache({
    onError: (error) => emitApiError(error),
  }),
  mutationCache: new MutationCache({
    onError: (error) => emitApiError(error),
  }),
});

export const trpcClient = createTRPCClient({
  router: routerType<AppRouter>(),
  links: [
    httpBatchLink({
      url: `${apiUrl}/trpc`,
      fetch: (input, init) => fetch(input, { ...init, credentials: "include" }),
    }),
  ],
});

export const trpc = createTRPCOptionsProxy({
  client: trpcClient,
  queryClient,
});
