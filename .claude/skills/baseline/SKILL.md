---
name: baseline
description: "Measure performance before an optimization (query count, latency percentiles, EXPLAIN plan, or a web page's load and frame timings) without touching business logic. Use before optimizing slow code."
argument-hint: "[endpoint, function or page]"
effort: medium
disable-model-invocation: true
---

Before changing anything, measure a baseline for: $ARGUMENTS

Do not touch business logic.

1. Count SQL queries for this request only (Prisma: log query events via `$on('query')`; TypeORM: `logging: ['query']` or a counting logger; Drizzle: a custom `logger` whose `logQuery` counts).
2. Write a script or test that calls it with realistic data and prints the total query count and p50 / p95 latency over repeated runs.
3. For slow SQL, run `EXPLAIN (ANALYZE, BUFFERS)` and summarize the plan: Seq Scan or Index Scan, rows removed by filter.
4. If it's cheap, add a test asserting the query count stays at or below the target, as a regression guard.
5. For a web page, measure a production build (`next build`, then `next start`), never the dev server: server response time over repeated requests, Lighthouse (LCP, CLS, TBT) as the median of several runs, and for animation the frame times from a trace on a real GPU, after one warm-up run.

Report the result in one line, e.g. "Baseline: 101 queries, p95 840 ms (20 connections, 10 s)" or "Baseline: LCP 3.1 s, TBT 420 ms (production build, median of 5)", and add it to the Log section of `SESSION.md`.
