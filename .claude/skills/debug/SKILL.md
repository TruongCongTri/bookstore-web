---
name: debug
description: "Systematic debugging when the cause is unknown: pin the symptom, rank 3 hypotheses with cheap ways to confirm each, no fixes until one is confirmed. Use for bugs, flaky tests, or wrong output."
argument-hint: "[symptom: input -> expected vs actual]"
effort: high
disallowed-tools: Edit Write NotebookEdit
---

Symptom: $ARGUMENTS

Read-only until the cause is confirmed.

1. Restate the symptom: exact input, expected result, actual result.
2. Give 3 hypotheses ranked by likelihood. For each: file:line, the mechanism, and the cheapest way to confirm or rule it out (a log line, a focused test, a query).
3. Do not propose fixes yet. Wait for me to pick the hypothesis to test.

Suspect these first:

| Bug | Typical tell | Fix direction |
| --- | --- | --- |
| Timezone | Off by one day for UTC+7 users near midnight | Store UTC, convert at the edges; test with a fixed TZ and fake timers |
| Floating-point money | Totals like 0.30000000000000004, rounding drift | Integer minor units or a Decimal type |
| Missing `await` | Passes in tests, flaky in prod, unhandled rejections | Add the `await`; enable `@typescript-eslint/no-floating-promises` |
| Pagination off-by-one | Rows duplicated or missing between pages | Stable sort with a tiebreaker (`id`), or cursor pagination |
| Shared mutable state | One request's data shows up in another | No module-level mutable state; pass context explicitly |
| Stale closure (React) | A handler sees old state | Functional `setState`; correct effect dependencies |
| Stale cache | Old value right after an update | Invalidate or revalidate on write; test write-then-read |
| Wrong equality | ObjectId, BigInt or Date compared with `===` | Compare normalized values (`.equals()`, `getTime()`) |

Once the cause is confirmed, continue with `/repro-test`, then `/implement`, then `/verify`.
