---
name: scaffold-feature
description: "Build one feature of the bookstore phase by phase in the repo you are in: an API module (contract, schema and migration, module, tests, events) or a web route (contract, data, UI, tests), following docs/guide.md and .claude/rules."
argument-hint: "[feature, e.g. admin contributors: list, detail, create, update, delete]"
disable-model-invocation: true
---

Build this feature in the current repo: $ARGUMENTS

Before planning, read:
- every file in `.claude/rules/`, which hold the conventions;
- the part of the guide the feature comes from (`docs/guide.md` in bookstore-api, `../bookstore-api/docs/guide.md` from bookstore-web) and its boxes in the checklist;
- `SESSION.md`, if it exists;
- one existing module or route of the same kind, to match its patterns.

Follow them exactly. If one seems wrong for this case, say so instead of deviating.

## Process
1. Plan first: show the plan, the full file tree and the contract (endpoints, fields, error codes, cache tags), then STOP for my review.
2. After I approve, implement ONE phase at a time. After each phase, run the checks below and STOP until I say "next".

## Phases in bookstore-api
- **P1 Contract:** request and response DTOs with their validation and OpenAPI metadata; the controller's routes with their status codes and guards, each throwing `NotImplementedException` until P3, so the spec can be generated and reviewed; the error codes; and for a storefront resource, its row for `bookstore-web/docs/api.md`.
- **P2 Schema:** the module's Drizzle tables with their constraints, the index every filter and sort needs, the generated migration, and seed data.
- **P3 Module:** repository, use cases, controllers and mappers, permissions, `If-Match` on admin edits, the module registered. Regenerate the OpenAPI spec.
- **P4 Tests:** unit tests for rules and mappers; integration tests on real Postgres (happy path, 400 / 404 / 409, pagination boundaries, the exact response shape); a flow proof for anything that touches money or stock.
- **P5 Events:** an outbox message for each state change, its handlers in the worker, and the tags the storefront must expire.

## Phases in bookstore-web
- **P1 Contract:** the path in `lib/api/endpoints.ts`, the shape in `lib/api/contracts.ts`, the tag in `lib/api/cache.ts`, the row in `docs/api.md`, and the stand-in's answer in `lib/mock-api/` while the API doesn't have the endpoint.
- **P2 Data:** the cached read in `lib/data/`; or for a write, the route handler or server action with its cross-site check and what it expires.
- **P3 UI:** the route with its loading, error and not-found states, server components first, its metadata, and its words in `lib/copy.ts`.
- **P4 Tests:** a Playwright flow on the production build, unit tests for the logic, axe on the new page.

## Checks after each phase
Run and show the output of whichever exist so far:
- bookstore-api: `npm run typecheck` (or `npx tsc --noEmit`), `npm run lint`, `npm test`, `npm run test:int`, `npm run build`.
- bookstore-web: `npx tsc --noEmit`, `npm run lint`, `npm run build`, `npx playwright test`.

Then list the files created, the decisions you made and anything you assumed.
