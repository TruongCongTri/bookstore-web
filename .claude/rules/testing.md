---
paths:
  - "**/*.{spec,test}.{ts,tsx}"
  - "e2e/**"
---

# Testing rules (web)

The repo has no tests yet. Sprint 1 adds Playwright with the first regression probes; the rules below are for what gets written from then on.

## General
- Name tests after the behavior, e.g. "opens a book's page at the top when the link is followed from the middle of the shelf".
- Test through public surfaces (a page in a browser, a route's response, an exported function), not private internals.
- Never mock the unit under test. Never weaken an assertion to make a test pass. Leave no `.only` or `.skip` behind.
- Never run a test against sanhobooks.com. Tests run against a fixture API, or the real API on a test database.

## Levels
- E2E (Playwright, `e2e/`), against the production build (`npm run build`, then `next start` on its own port), never `next dev`:
  - storefront: home -> book page -> add to cart -> cart; the shelf pages; a blog post; a policy page;
  - once checkout exists: browse -> cart -> pay (test mode) -> the order shows in the account, and in the admin.
- Unit (Vitest, with React Testing Library for components), for what needs no WebGL: the cart's lines, the catalogue filter, formatting, the server client (success, a problem document, a wrong envelope, a timeout, a retry), and the webhook route (good signature, tampered body, unknown tag, oversized body).
- axe on each page template. Visual comparison on the main templates once the design settles.

## The 3D scene
- Assert what a reader could observe: which book is selected, the address, the scroll position, what the page says. Not the scene's private numbers.
- Wait for a state (a selector, a settled flag), never for a fixed time.
- Run once with reduced motion too: the page must work without the animations.
- Take frame timings on a real GPU, after one warm-up run. A software renderer's timings mislead.

## Budgets
- Lighthouse on the production build: LCP < 2.5 s, CLS < 0.1, TBT < 200 ms. These are starting budgets: confirm them on the home page's 3D scene, a book page and the cart before CI enforces them.
- A JavaScript bundle size limit for the first load, with the 3D chunk counted on its own.
