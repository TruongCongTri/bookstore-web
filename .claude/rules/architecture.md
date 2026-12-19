# Architecture

## Two repos, one contract
- `bookstore-api`: NestJS REST API, a modular monolith. One image, two processes: `src/main.ts` (HTTP) and `src/worker.ts` (outbox relay and handlers, queues, scheduled jobs).
- `bookstore-web`: Next.js App Router storefront, and later the admin. It also holds the thin backend for sign-in: route handlers that keep tokens in httpOnly cookies.
- They sit side by side and never import each other. They share only the contract: the OpenAPI spec the API publishes, described for people in `bookstore-web/docs/api.md`.
- npm in both, with a committed lockfile. Pre-1.0 packages are installed at exact versions.
- The design is `bookstore-api/docs/guide.md`. Where a rule file and the guide disagree, the guide wins: say so, and fix the rule.

## Contract-first rule
- An endpoint change starts with the contract: the DTOs in the API (request, response, error codes), then the regenerated OpenAPI spec, then the API's code, then the web.
- The API validates requests with the DTOs and shapes every response to them.
- The web takes its types from the spec (`openapi-typescript`). Until the spec is published they are written by hand in `lib/api/contracts.ts`, and `docs/api.md` is the reference.
- Never hand-write a type that duplicates a contract type somewhere else.

## Who calls whom
- Browsers call only the web's own routes. The web's server calls the API with a bearer token. The API accepts no browser origin and sets no cookies.
- The API tells the web that something changed through one signed webhook, `POST /api/revalidate`, sent from its outbox.
- Inside the API, modules talk through exported services or events. Only a module's own code imports its tables.
