---
name: verify
description: "Verify a change with evidence: typecheck, lint, target and full tests, after-numbers for optimizations, a mutation check, and uncovered edge cases. Use after implementing a change."
effort: high
disable-model-invocation: true
---

Verify the current change with evidence, not opinion.

1. Run `git diff --stat` and name what changed in one line.
2. Run typecheck, lint, the target test, then the full suite, using the scripts in package.json. Show each result in one line.
3. If `SESSION.md` has a baseline, rerun the same measurement and report before -> after. Add the after-number to its Log section.
4. Mutation check: name the single line or condition that makes the fix work, and tell me exactly what to remove to prove the test turns red. Do not change it yourself; I'll do it on screen.
5. List up to 5 edge cases the tests don't cover yet, ranked by risk (concurrency, empty or null input, boundaries, error paths, auth). No code.

If anything fails, stop and show the failure instead of working around it.
