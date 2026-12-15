"use client";

import { createContext, use, useContext, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { QueryClient, type QueryKey, type QueryOptions, type QueryState } from "@/lib/api/queryClient";

const QueryClientContext = createContext<QueryClient | null>(null);

/** One query client per browser tab (and per request on the server, which only renders what is seeded). */
export function QueryProvider({ children }: { children: ReactNode }) {
  const [client] = useState(() => new QueryClient());
  return <QueryClientContext value={client}>{children}</QueryClientContext>;
}

export function useQueryClient(): QueryClient {
  const client = useContext(QueryClientContext);
  if (!client) throw new Error("useQueryClient() outside <QueryProvider>");
  return client;
}

function useQueryState<T>(client: QueryClient, opts: QueryOptions<T>): QueryState<T> {
  const hash = JSON.stringify(opts.queryKey);
  const [subscribe, getState] = useMemo(() => {
    const key = JSON.parse(hash) as QueryKey;
    return [(cb: () => void) => client.subscribe(key, cb), () => client.getState<T>(key)] as const;
  }, [client, hash]);
  return useSyncExternalStore(subscribe, getState, getState);
}

/** A query's state; fetched (once at a time, then cached) while `enabled`. */
export function useQuery<T>(opts: QueryOptions<T>, { enabled = true }: { enabled?: boolean } = {}): QueryState<T> {
  const client = useQueryClient();
  const state = useQueryState(client, opts);
  const hash = JSON.stringify(opts.queryKey);
  useEffect(() => {
    if (enabled) client.prefetch(opts);
    // The key says what is fetched.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, hash, enabled]);
  return state;
}

/** A query's data under `<Suspense>`: suspends until it is here; null when it can't be had. */
export function useSuspenseQuery<T>(opts: QueryOptions<T>): T | null {
  const client = useQueryClient();
  useQueryState(client, opts);
  return use(client.read(opts));
}
