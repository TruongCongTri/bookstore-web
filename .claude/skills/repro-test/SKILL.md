---
name: repro-test
description: "Write one failing test that reproduces a bug or specifies new behavior, without changing application code. Use after diagnosis and before any fix."
argument-hint: "[behavior to reproduce]"
effort: high
disable-model-invocation: true
---

Write ONE failing test that reproduces: $ARGUMENTS

Do not change any application code.

- Read `SESSION.md` if it exists, and cover its edge cases as separate `it()` blocks.
- Use the existing test setup; copy patterns from the nearest existing spec file.
- Test through the public surface (a service method, or HTTP via supertest), not private internals.
- Name the test after the behavior, e.g. "rejects the second booking for the same slot when two requests arrive concurrently".
- Do not mock the unit under test. For concurrency or SQL behavior, use the real test database, not mocks.

Then run only this test file and confirm it fails for the right reason: an assertion failure, not a compile error, a missing env var or a connection error. Report the command you ran and the failure message.
