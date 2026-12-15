import type { Usable } from "react";
import { ApiError, backoff } from "./errors";

/*
 * The browser's cache of what the site's own API routes answer, keyed by
 * query (as TanStack Query does, whose names it follows, so that it can be
 * swapped in): one request at a time per key however many components ask;
 * an answer is fresh for `staleTime`, then refetched in the background while
 * the old one still shows; failures worth retrying (no answer, 429, 5xx)
 * are tried again with backoff; answers no component has used for `gcTime`
 * are dropped. Data the server rendered with comes in by `setData` (the
 * book page seeds its book's detail), so the browser doesn't fetch it again.
 *
 * A server render has its own client (one per request), which never fetches:
 * what it doesn't have seeded renders as pending.
 */

export type QueryKey = readonly (string | number)[];

export interface QueryOptions<T> {
  queryKey: QueryKey;
  queryFn: (ctx: { signal: AbortSignal }) => Promise<T>;
  /** How long an answer is fresh (ms): no refetch before then. */
  staleTime?: number;
  /** Tries after the first, for failures worth retrying. */
  retry?: number;
}

export interface QueryState<T> {
  status: "pending" | "success" | "error";
  data: T | undefined;
  error: unknown;
  /** A request for it is out. */
  fetching: boolean;
  updatedAt: number;
}

/** A promise React's `use` reads at once when it has settled (it looks for these fields). */
type Thenable<T> = Promise<T> & { status: "pending" | "fulfilled"; value?: T };

/** For React's `use`: a pending thenable, or a fulfilled one with its value. */
const usable = <T>(t: Thenable<T>) => t as Usable<T>;

interface Entry<T> {
  state: QueryState<T>;
  inflight: Promise<T> | null;
  listeners: Set<() => void>;
  gc: ReturnType<typeof setTimeout> | null;
  /** For Suspense readers: settles with the data, or null on a failure. */
  thenable: Thenable<T | null> | null;
  settle: ((v: T | null) => void) | null;
  /** The server rendered with this; it is on its way into the page (no fetching it until then). */
  expectUntil: number;
}

const isServer = typeof window === "undefined";
/**
 * The time, in the browser. A server render never fetches, so its client has no use for the clock, and reading it
 * while rendering would stop Next from prerendering the page around it (a book page's HTML would come without it).
 */
const now = () => (isServer ? 0 : Date.now());
const hashOf = (key: QueryKey) => JSON.stringify(key);
const PENDING: QueryState<never> = Object.freeze({ status: "pending", data: undefined, error: null, fetching: false, updatedAt: 0 });

function fulfilled<T>(value: T): Thenable<T> {
  const t = Promise.resolve(value) as Thenable<T>;
  t.status = "fulfilled";
  t.value = value;
  return t;
}

/** Worth another try: no answer, a timeout, rate limiting, a server error. */
const retryable = (e: unknown) => (e instanceof ApiError ? e.retryable : e instanceof TypeError);

export class QueryClient {
  readonly defaults: { staleTime: number; gcTime: number; retry: number };
  #entries = new Map<string, Entry<unknown>>();

  constructor(defaults: Partial<QueryClient["defaults"]> = {}) {
    this.defaults = { staleTime: 5 * 60_000, gcTime: 30 * 60_000, retry: 2, ...defaults };
  }

  #entry<T>(key: QueryKey): Entry<T> {
    const hash = hashOf(key);
    let e = this.#entries.get(hash) as Entry<T> | undefined;
    if (!e) {
      e = { state: PENDING, inflight: null, listeners: new Set(), gc: null, thenable: null, settle: null, expectUntil: 0 };
      this.#entries.set(hash, e as Entry<unknown>);
      this.#scheduleGc(hash, e as Entry<unknown>);
    }
    return e;
  }

  #scheduleGc(hash: string, e: Entry<unknown>) {
    if (isServer || e.listeners.size) return;
    if (e.gc) clearTimeout(e.gc);
    e.gc = setTimeout(() => {
      if (!e.listeners.size && !e.inflight) this.#entries.delete(hash);
    }, this.defaults.gcTime);
  }

  #set<T>(e: Entry<T>, patch: Partial<QueryState<T>>, silent = false) {
    e.state = { ...e.state, ...patch };
    if (e.state.status !== "pending") {
      const value = e.state.status === "success" ? (e.state.data as T) : null;
      if (e.settle) {
        e.thenable!.status = "fulfilled";
        e.thenable!.value = value;
        e.settle(value);
        e.settle = null;
      } else if (e.thenable?.value !== value) {
        e.thenable = fulfilled(value);
      }
    }
    if (!silent) e.listeners.forEach((l) => l());
  }

  getState<T>(key: QueryKey): QueryState<T> {
    return (this.#entries.get(hashOf(key))?.state as QueryState<T> | undefined) ?? PENDING;
  }

  getData<T>(key: QueryKey): T | undefined {
    return this.getState<T>(key).data;
  }

  subscribe(key: QueryKey, listener: () => void): () => void {
    const hash = hashOf(key);
    const e = this.#entry(key);
    e.listeners.add(listener);
    if (e.gc) clearTimeout(e.gc);
    return () => {
      e.listeners.delete(listener);
      this.#scheduleGc(hash, e as Entry<unknown>);
    };
  }

  /**
   * Puts an answer in (data the server rendered with). `silent` doesn't tell
   * the components showing it, for a call during a render (call `notify`
   * after); Suspense readers waiting on it go on either way.
   */
  setData<T>(key: QueryKey, data: T, { silent = false }: { silent?: boolean } = {}) {
    const e = this.#entry<T>(key);
    e.expectUntil = 0;
    this.#set(e, { status: "success", data, error: null, updatedAt: now() }, silent);
  }

  /**
   * The server couldn't have it (its seed failed): Suspense readers go on
   * without it. Data already cached is kept.
   */
  setFailed(key: QueryKey, error: unknown, { silent = false }: { silent?: boolean } = {}) {
    const e = this.#entry(key);
    e.expectUntil = 0;
    if (e.state.status === "pending") this.#set(e, { status: "error", error }, silent);
  }

  notify(key: QueryKey) {
    this.#entries.get(hashOf(key))?.listeners.forEach((l) => l());
  }

  /** The server rendered with this: it will be put in shortly (by `setData`); fetch it only if it isn't, after `ms`. */
  expect(key: QueryKey, ms = 3000) {
    const e = this.#entry(key);
    if (e.state.status === "pending") e.expectUntil = now() + ms;
  }

  #isStale(e: Entry<unknown>, staleTime = this.defaults.staleTime) {
    return e.state.status !== "success" || now() - e.state.updatedAt > staleTime;
  }

  /** The answer, fetched now unless a fresh one is cached (one request per key at a time). */
  fetch<T>(opts: QueryOptions<T>): Promise<T> {
    const e = this.#entry<T>(opts.queryKey);
    if (!this.#isStale(e as Entry<unknown>, opts.staleTime)) return Promise.resolve(e.state.data as T);
    if (e.inflight) return e.inflight;
    if (isServer) return Promise.reject(new Error(`No server data for ${hashOf(opts.queryKey)}`));
    const tries = 1 + (opts.retry ?? this.defaults.retry);
    const run = async (): Promise<T> => {
      for (let attempt = 1; ; attempt++) {
        try {
          return await opts.queryFn({ signal: new AbortController().signal });
        } catch (err) {
          if (attempt >= tries || !retryable(err)) throw err;
          await new Promise((r) => setTimeout(r, backoff(attempt)));
        }
      }
    };
    this.#set(e, { fetching: true });
    const p = run().then(
      (data) => {
        e.inflight = null;
        this.#set(e, { status: "success", data, error: null, fetching: false, updatedAt: now() });
        return data;
      },
      (error: unknown) => {
        e.inflight = null;
        // A failed refetch keeps the answer it had.
        this.#set(e, e.state.status === "success" ? { fetching: false, error } : { status: "error", error, fetching: false });
        throw error;
      },
    );
    e.inflight = p;
    return p;
  }

  /** What is cached (fresh or not), else fetched. */
  ensure<T>(opts: QueryOptions<T>): Promise<T> {
    const s = this.getState<T>(opts.queryKey);
    return s.status === "success" ? Promise.resolve(s.data as T) : this.fetch(opts);
  }

  /** Fetches it ahead of need, unless fresh; failures are left for the reader to retry. */
  prefetch<T>(opts: QueryOptions<T>) {
    if (isServer) return;
    const e = this.#entry<T>(opts.queryKey);
    if (e.expectUntil > now() || !this.#isStale(e as Entry<unknown>, opts.staleTime)) return;
    this.fetch(opts).catch(() => {});
  }

  /**
   * For a component under `<Suspense>` (with React's `use`): settles with the
   * data, or null if it can't be had; fetching it if need be. A server
   * render waits for its seed, briefly.
   */
  read<T>(opts: QueryOptions<T>): Usable<T | null> {
    const e = this.#entry<T>(opts.queryKey);
    if (e.state.status !== "pending") {
      if (!isServer && e.state.status === "success" && this.#isStale(e as Entry<unknown>, opts.staleTime)) this.prefetch(opts);
      return usable((e.thenable ??= fulfilled(e.state.status === "success" ? (e.state.data as T) : null)));
    }
    if (!e.thenable) {
      const pending = new Promise<T | null>((resolve) => (e.settle = resolve)) as Thenable<T | null>;
      pending.status = "pending";
      e.thenable = pending;
      const wait = isServer ? 4000 : e.expectUntil - now();
      if (wait > 0) {
        const t = setTimeout(() => {
          if (e.state.status !== "pending") return;
          if (isServer) this.#set(e, { status: "error", error: new Error("not seeded") }, true);
          else this.fetch(opts).catch(() => {});
        }, wait);
        (t as { unref?: () => void }).unref?.();
        return usable(e.thenable);
      }
    }
    if (!isServer && !e.inflight && e.expectUntil <= now()) this.fetch(opts).catch(() => {});
    return usable(e.thenable);
  }
}
