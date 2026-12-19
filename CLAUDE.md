# Project instructions: bookstore-web

@AGENTS.md

The bookstore's storefront: Next.js 16.5 (App Router, Cache Components), React 19, Tailwind CSS 4, Three.js, GSAP and Lenis. Everything the shop shows is read on the server from the API, `bookstore-api`, a separate repo beside this one. Until `SANHO_API_URL` is set, a stand-in inside the app (`lib/mock-api`) answers the same contract from the public sanhobooks.com store.

`README.md` describes the site as built, and `docs/api.md` is the contract with the API. What to build next is in `../bookstore-api/docs/`: `guide.md` is the design (section 4 is this repo), `checklist-b-fe.md` has the boxes, `sprint-plan.md` has the order. Area rules live in `.claude/rules/` and load when you read or edit matching files. If you reach files through the shell instead, read the matching rule file first.

## Commands
<!-- Update this list when a script is added or renamed. -->
- Install: `npm install`. Settings: copy `.env.example` to `.env.local`; every value is optional
- Dev: `npm run dev` (port 3000). If a dev server is already running there, leave it alone and don't start a second one
- Typecheck: `npm run typecheck`; until sprint 1 adds that script, `npx tsc --noEmit`
- Lint: `npm run lint`
- Build: `npm run build`. While the stand-in is in use, the build reads sanhobooks.com from every worker: set the environment variable `CIRCLE_NODE_TOTAL=5` for it (Next then uses four workers), and don't retry a failed build at once
- Run a build: `npm run start`, or on another port for a test, `npx next start -p 3100`. Stop only the server you started
- Tests: none in the repo yet. Sprint 1 adds Playwright (`npx playwright test`), run against the production build
- Format: there is no Prettier config, and many files are hand-formatted. Run `npx prettier --print-width 140 --write` only on a file you created, or on one that already passes `npx prettier --print-width 140 --check`

## How to work
- Work in small, reviewable steps. Don't edit files until the plan is agreed; when I say "go", implement only the agreed step.
- If `SESSION.md` exists, read it before any task. Its acceptance criteria are the spec; its constraints are hard limits.
- Cite file:line for every claim about the code.
- If something is ambiguous, ask instead of assuming.
- Match existing patterns (naming, error handling, test style) before introducing new ones.
- Keep diffs minimal. Don't reformat or rename unrelated code. No new dependencies without asking.
- Never modify an existing test to make it pass. If a test looks wrong, explain why and stop.
- After each change, report: files changed, assumptions made, and the exact command that verifies it.
- Commit only when I ask.
- Next.js 16.5 is newer than what you remember. Before using a routing, caching or config API, read its guide in `node_modules/next/dist/docs/`, as `AGENTS.md` asks.
- The stand-in reads a real shop's site, sanhobooks.com. Never loop over it or load-test against it.
- After a change in behaviour, update `README.md`. After a change in what the site reads from the API, update `docs/api.md`, `lib/api/contracts.ts` and `lib/api/endpoints.ts` together.
- The design decisions are the guide's, and the site as built comes first where the guide's section 4 is older. If a rule or a skill disagrees with either, say so.

## Code rules
- TypeScript strict. No `any`, no `@ts-ignore`, no `as` casts to silence errors or on external data, no non-null `!` without a stated reason.
- Every async call is awaited or deliberately handled. No floating promises, no `forEach(async ...)`.
- Validate what comes from outside. The API's answers are checked in `lib/api/http.ts` (the contract's envelopes; the OpenAPI schema once it is published). Route-handler bodies and form input are validated on the server before use. Never render HTML from the API.
- Never swallow errors. Log them with context: `[api]` lines carry the request id. Never show a stack trace or the API's internals to a visitor.
- The API's address and token stay on the server: no server setting behind `NEXT_PUBLIC_`, and the browser calls only this site's own routes.

## Workflow
For any fix, optimization or feature, follow this order:
1. `/diagnose <task>`: read-only analysis, root causes with file:line, two fix options.
2. `/repro-test <behavior>` for a bug or feature, or `/baseline <target>` for an optimization: evidence before change.
3. `/implement <option>`: the agreed minimal change.
4. `/verify`: typecheck, lint, tests, after-numbers, mutation check, uncovered edge cases.

Use `/debug <symptom>` when the cause of a bug is unknown, `/scaffold-feature <feature>` to build a new route phase by phase, and the `diff-reviewer` subagent for a fresh review before committing. Sign-in and checkout branches also get `/code-review high`.

## Definition of done
- The failing test now passes, unchanged. Where the repo has no test for the behaviour yet, say what you ran instead (the build, the page, the viewport) and what it showed.
- Typecheck and lint are clean, and `npm run build` passes.
- Optimizations report before and after numbers from the same measurement, on a production build.
- `README.md` and `docs/api.md` say what the code now does.
- The diff contains no unrelated changes.
