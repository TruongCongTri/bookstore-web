---
name: slice-patterns
description: "Designs, required tests and review traps for idempotent endpoints and webhooks, outbox messages and their handlers, rate limiters, request validation with error mapping, and LLM service wrappers with structured output. Use when building or reviewing one of these in NestJS."
---

# Production-grade slice patterns

## Idempotent endpoint
- If the framework ships this (NestJS 12: `@nestjs/idempotency`, with a store that survives a restart), use it instead of building the table, and keep the tests below. Guard in the database as well: a unique constraint on what the request creates catches the retry that gets past the package.
- Design: the client sends an `Idempotency-Key` header. Table `idempotency_keys`: key (unique), request_hash, status (processing or completed), response_code, response_body, created_at.
- Flow: INSERT the key with status processing first, and let the unique constraint pick the winner under concurrency. Run the operation, then store the response.
  - Same key + same request hash: return the stored response, no side effect.
  - Same key + different hash: 422. Key still processing: 409. Missing header: 400.
  - Keys expire after 24 hours.
- Tests: a repeat returns an identical response and runs the side effect once; 5 concurrent requests with one key run it once; a different body returns 422.
- Traps: SELECT-then-INSERT (still racy); a failed request leaving its key stuck in processing; the stored response saved outside the transaction that did the side effect.

## Webhook receiver
- If the framework ships verification (NestJS 12: `@nestjs/webhooks`, with a signature scheme per provider), use it. It still needs the raw body, and the dedupe below is still yours.
- Verify the HMAC signature over the RAW body (`NestFactory.create(AppModule, { rawBody: true })`, then `req.rawBody`) using `crypto.timingSafeEqual`; 401 on mismatch.
- Dedupe by the provider's event id with a unique constraint. Return 200 fast and process asynchronously.
- Tests: valid signature, tampered body, replayed event id, out-of-order events.
- Traps: a signature computed over parsed JSON (re-serializing changes the bytes); `===` instead of `timingSafeEqual`, which also throws on unequal lengths, so compare lengths first.

## Outbox message and handler
- Design: the state change and its message are written in one database transaction. A relay delivers messages after the commit, at least once, so every handler must be safe to run twice.
- If the framework ships this (NestJS 12: `@nestjs/outbox`), use it instead of writing the relay: leases, ordering, retries and dead letters are the parts that go wrong.
- Payloads are thin: ids and the aggregate's version. The handler loads the current state and ignores a message older than what it already applied.
- A key orders messages: those with one key are handled in commit order, and a failing one holds back the rest. Key by the thing whose order matters (the order, not the product), and give no key where order doesn't matter.
- A handler that writes to the database commits its write and its "handled" record together. One with an outside effect makes the effect idempotent at the target: an upsert, a provider idempotency key, a unique row per send.
- Tests: a rolled-back transaction leaves no message; a handler run twice has one effect; messages with one key are handled in order; a poison message ends in the dead letters and raises an alert; a crash between the handler and the delete still gives one effect.
- Traps: publishing to a queue after the commit instead (a crash in between loses the event); the message written on a different connection than the business transaction; payloads that copy data and go stale; the relay running in every web instance; a hot key that makes unrelated requests wait in line; dead letters nobody looks at.

## Rate limiter
- Ask first whether `@nestjs/throttler` is allowed, or whether it should be hand-built.
- Decide out loud:
  - the key: user id or API key; IP only behind a trusted proxy config;
  - the algorithm: fixed window is simplest but allows a 2x burst at window edges; token bucket is smoother;
  - the storage: in-memory for one instance, Redis for several.
- Over the limit: 429 with a `Retry-After` header. Inject the clock so tests control time.
- Tests with a fake clock: N allowed; N+1 gets 429 with Retry-After; allowed again after the window; separate keys don't affect each other.
- Traps: Redis INCR and EXPIRE as two separate calls (use MULTI or a Lua script); a Map that never evicts; hard-coded `Date.now()`; trusting `X-Forwarded-For` without proxy config; no stated choice of fail-open or fail-closed when Redis is down.

## Validation and error mapping
- Validate with the contract Zod schemas through a global `ZodValidationPipe`. If the repo already uses class-validator, follow it: nested objects need `@ValidateNested()` and `@Type()`, arrays need `{ each: true }`, and the pipe uses whitelist, forbidNonWhitelisted and transform.
- A global exception filter maps: domain NotFound to 404; Prisma `P2002` to 409; Prisma `P2025` to 404; validation to 400 with field errors; business rules to 422; anything else to 500 with a generic message, details only in logs.
- Without Prisma (Drizzle, a raw driver): walk `error.cause` for the PostgreSQL code, and map `23505` (unique) and `23514` (check) to 409.
- Where the project has its own table of statuses, follow it: many APIs answer 409, not 422, when a request conflicts with the current state (out of stock, an invalid transition).
- Keep the API's existing error shape; default to RFC 9457 problem+json.
- Tests: invalid body returns 400 naming the fields; unknown field 400; duplicate 409; unknown id 404; unexpected error 500 with no internals.
- Traps: nested validation silently skipped; implicit conversion surprises (the string "false" becoming true); everything mapped to 500; ORM messages leaked to clients.

## LLM service wrapper (structured extraction)
- Depend on an injected `LlmClient` interface so tests can mock it.
- Time out every call with `AbortController` (e.g. 10 s). Validate the output with `schema.safeParse`; never `JSON.parse(...) as T`.
- Invalid output: retry once, appending the Zod error messages to the prompt.
- Transport errors: retry 429, 5xx and timeouts up to 2 times with exponential backoff and jitter; never retry 400 or 401.
- After retries: return `{ ok: false, reason }` instead of throwing, and log the raw output, latency and attempt count.
- User text goes in the user message, clearly delimited, never in the system prompt.
- Tests with a mocked client: valid JSON; invalid then valid; always invalid (fallback after N); a hang (timeout); a 400 (no retry); non-JSON text.
- Traps: `as` casts instead of parsing; no timeout; unbounded retries or retrying non-retryable errors; prompt injection through concatenated user text; tests that call the real API.
