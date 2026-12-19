---
name: optimize-patterns
description: "Known fixes and review traps for N+1 queries, missing indexes, sequential or blocking loops, race conditions (double-spend, inventory, booking) and Next.js waterfalls, caching or re-renders. Use when diagnosing, fixing or reviewing performance or concurrency problems in NestJS, Prisma/TypeORM/Drizzle, Postgres or Next.js."
---

# Optimization and concurrency patterns

For each problem: how to spot it, fix options (simplest first), traps to check in the diff, and the proof to show.

## N+1 query
- Spot: `await` on a repository call inside `for` or `map`; lazy relations; GraphQL field resolvers; query count grows with row count.
- Fix: load the relation in one query (`include`, `relations`, Drizzle's `with` or a join); or one `WHERE id IN (...)` query, then group with a `Map`; DataLoader for GraphQL resolvers.
- Traps: over-fetching (including every relation); several one-to-many joins multiplying rows; pagination broken by joins (TypeORM `take/skip` vs `limit/offset`); `IN` results losing the original order; the empty-list case.
- Proof: queries go from 1 + N to 2; latency before and after; a test that asserts the query count.

## Missing index
- Spot: `EXPLAIN (ANALYZE, BUFFERS)` shows a Seq Scan on a large table with many rows removed by filter.
- Fix: a composite index matching the query, equality columns first, then the range or sort column, e.g. `(user_id, created_at DESC)`.
- Traps: wrong column order; an index on a low-selectivity column alone; duplicating an existing index; `CREATE INDEX CONCURRENTLY` cannot run inside a transaction, so check how the migration tool wraps migrations.
- Proof: the plan switches to an Index Scan; execution time before and after.

## Sequential or blocking loop
- Spot: `for ... await` over independent calls; `forEach(async ...)`, which awaits nothing; sync CPU or I/O work in a request (`bcrypt.hashSync`, `fs.readFileSync`, a huge `JSON.parse`).
- Fix: run calls concurrently with a limit (chunked `Promise.all` or `p-limit`); `Promise.allSettled` when partial failure is acceptable; move CPU-heavy work to a worker thread or a queue; replace sync fs with async.
- Traps: unbounded `Promise.all` over thousands of items (exhausts the DB pool or hits rate limits); dropped error handling; changed result order; failure semantics left undecided (fail fast or collect errors).
- Proof: wall-clock time before and after.

## Race condition: double-spend, inventory, booking
- Spot: read, check in JS, then write as separate statements (`findOne`, `if`, `save`), with no transaction or a transaction without locks.
- Fix, simplest first:
  1. Atomic conditional update: `UPDATE products SET stock = stock - $1 WHERE id = $2 AND stock >= $1`, then check exactly 1 row changed.
  2. Database constraint: a unique index (one booking per slot) or a Postgres exclusion constraint for overlapping ranges; map the violation to 409.
  3. Pessimistic lock: a transaction with `SELECT ... FOR UPDATE`.
  4. Optimistic lock: a version column plus retry on conflict.
  5. Distributed lock (Redis): last resort; needs a TTL and failure handling.
- Traps: writes through the global `prisma`, `this.repo` or the injected Drizzle `db` inside a transaction, which escape it (the most common bug here); a network call inside the transaction, which holds its locks while it waits; assuming the default READ COMMITTED isolation prevents the race (it doesn't); locking several rows in inconsistent order (deadlocks; lock in sorted-ID order); an in-memory mutex (works on one instance only); tests built on mocks, which can't reproduce a race.
- Proof: N parallel requests against the real database (`Promise.all`) go from N successes to exactly the allowed number, and the final state is never invalid.

## Next.js waterfalls and re-renders
- Spot a waterfall: sequential `await`s in a Server Component, or parent-to-child `useEffect` fetch chains; the network timeline shows a staircase.
- Fix: start independent fetches together with `Promise.all`; put slow parts behind `<Suspense>`; fetch on the server instead of in client effects; dedupe with React `cache()`.
- Spot re-renders: React DevTools Profiler; a context value recreated every render; inline objects or functions passed to memoized children; state held too high.
- Fix: move state down or split the context; memoize the context value; add `memo` and stable callbacks only where the Profiler shows a cost; check whether React Compiler is enabled first.
- Cache Components (`"use cache"`): a cached function can't read `cookies()`, `headers()` or `searchParams`, and neither can a helper it calls, so read them outside and pass the values in. Every argument is part of the cache key, so a per-visitor argument makes one entry per visitor. A cached read with no tag can only expire by time. An error thrown inside loses its class and its `code`, so return expected failures as values.
- Traps: caching APIs from a different Next.js version; `Promise.all` over fetches that depend on each other; `useMemo` and `useCallback` everywhere with no measurement; `"use client"` pushed too high; server-only secrets moved to the client.
- Proof: network timeline and Profiler render counts before and after.
