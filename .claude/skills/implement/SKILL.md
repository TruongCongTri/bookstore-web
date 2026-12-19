---
name: implement
description: "Implement the agreed fix option as a minimal diff that makes the failing test pass without modifying it. Use only after diagnosis and a failing test or baseline."
argument-hint: "[option, e.g. A, or a short description]"
disable-model-invocation: true
---

Implement: $ARGUMENTS

Constraints:
- Make the failing test pass WITHOUT modifying the test file.
- Minimal diff: touch only the files the plan named. Keep the public API and response shape unless the plan changes them.
- Follow the repo's existing patterns for errors, logging and naming.
- No `any`, no `as` casts on external data, no swallowed errors, no new dependencies.
- Inside a database transaction, every read and write uses the transaction client.
- For concurrency work (race conditions, idempotency, locks), reason through two requests interleaving before you write the code.

Then run the target test. Report the diff file by file, the assumptions you made, and the test result.
